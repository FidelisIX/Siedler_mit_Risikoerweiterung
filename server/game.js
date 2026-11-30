'use strict';

const { buildBoard, validateCustomMap, playableCount, neighborIds, distance, MapError, PRESETS } = require('./map');

const RESOURCES = ['holz', 'stein', 'nahrung', 'erz'];
const TERRAIN_RESOURCE = { wald: 'holz', steinbruch: 'stein', acker: 'nahrung', mine: 'erz', wasser: 'nahrung' };
// Geländewürfel: vier Geländeseiten und zwei Sterne (Stern = gewürfelte Region produziert doppelt).
const TERRAIN_DIE = ['wald', 'steinbruch', 'acker', 'mine', 'stern', 'stern'];
const BUILDINGS = {
  dorf: { name: 'Dorf', article: 'ein', cost: { holz: 1, stein: 1, nahrung: 1 }, points: 1, production: 1 },
  stadt: { name: 'Stadt', article: 'eine', cost: { nahrung: 2, erz: 2 }, points: 2, production: 2 },
  hafen: { name: 'Hafen', article: 'einen', cost: { holz: 2, stein: 1, nahrung: 1 }, points: 1, production: 1 },
  markt: { name: 'Markt', article: 'einen', cost: { holz: 2, stein: 1 }, points: 1, production: 0 },
  monument: { name: 'Monument', article: 'ein', cost: { holz: 1, stein: 2, nahrung: 1, erz: 2 }, points: 3, production: 0 },
  schiff: { name: 'Schiff', article: 'ein', cost: { holz: 1, erz: 1 }, points: 0, production: 0 },
  fischerei: { name: 'Fischerei', article: 'eine', cost: { holz: 1, nahrung: 1 }, points: 0, production: 1 },
  // Nur in der Eroberungs-Variante:
  wachturm: { name: 'Wachturm', article: 'einen', cost: { holz: 1, stein: 2 }, points: 0, production: 0, conquestOnly: true },
  limes: { name: 'Limes', article: 'einen', cost: { holz: 1, stein: 3 }, points: 0, production: 0, conquestOnly: true },
};
const START_RESOURCES = { holz: 2, stein: 2, nahrung: 2, erz: 1 };
const COLORS = ['#e8590c', '#1c7ed6', '#2f9e44', '#f59f00', '#ae3ec9', '#0ca678'];
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 6;
// Siegbedingungen: Punkteziel (beide Varianten) oder – nur in der Eroberung – Vernichtung.
const VICTORY_MODES = [
  { id: 'punkte', name: 'Punkteziel', variants: ['klassisch'] },
  { id: 'punkte_vernichtung', name: 'Punkteziel oder alle Gegner besiegen', variants: ['eroberung'] },
  { id: 'vernichtung', name: 'Nur alle Gegner besiegen', variants: ['eroberung'] },
];
const TARGET_OPTIONS = [10, 12, 15, 20];
const ROUND_LIMIT_OPTIONS = [0, 20, 30, 40]; // 0 = kein Rundenlimit („Kurzes Spiel“ sonst)
const VOTE_FIRST_ROUND = 150; // ohne Rundenlimit: nach dieser Runde abstimmen, ob es weitergeht …
const VOTE_INTERVAL = 25; // … und danach alle 25 Runden erneut
const TEAMS = ['A', 'B', 'C'];
// Positionsspiel: Viertel = drei eigene, gegenseitig benachbarte Landgebäude; Streuung = Gebäude in vielen Regionen.
const POSITION = {
  quarterPoints: 1, // je Viertel
  spread: [{ regions: 6, points: 2 }, { regions: 4, points: 1 }], // höchste erfüllte Stufe zählt
};
const HEX_DIRECTIONS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const BANK_RATE = 3;
const MARKT_RATE = 2;
const LOG_LIMIT = 60;
const LAND_PER_PLAYER = 5;
const HOST_HANDOVER_MS = 15_000; // so lange darf ein getrennter Gastgeber zurückkommen
const SNAPSHOT_VERSION = 4;
// Ältere Sicherungen mit den früheren Gebäudenamen (bis F-011) werden beim Laden umgerechnet.
const LEGACY_BUILDING_TYPES = { siedlung: 'dorf', gut: 'stadt' };
const REAL_CLOCK = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => {
    const timer = setTimeout(fn, ms);
    if (timer.unref) timer.unref();
    return timer;
  },
  clearTimeout: (timer) => clearTimeout(timer),
};
const MAP_OPTIONS = [
  { kind: 'random', name: 'Zufällige Inselgruppe' },
  { kind: 'kontinent', name: 'Kontinent (ohne Wasser)' },
  ...PRESETS.map((p) => ({ kind: 'preset', id: p.id, name: p.name })),
];

const VARIANTS = [
  { id: 'klassisch', name: 'Klassisch' },
  { id: 'eroberung', name: 'Eroberung (Truppen & Kämpfe)' },
];
// Regeln der Eroberungs-Variante.
const CONQUEST = {
  recruitCost: { nahrung: 1, erz: 1 },
  attackCost: { nahrung: 1 },
  maxGarrison: 6,
  attacksPerTurn: 2,
  movesPerTurn: 1,
  graceRounds: 2, // in diesen ersten Runden sind keine Angriffe erlaubt
  // Stationäre Truppen: feste Besatzung jedes Landgebäudes. Sie verteidigen nur, ziehen nie
  // mit und gehen im Kampf nicht verloren.
  stationary: { dorf: 1, stadt: 2, hafen: 1, markt: 1, monument: 1, wachturm: 2, limes: 3 },
  // Wachturm: +1 Verteidigung für eigene Gebäude im Umkreis von 2 Feldern, zwei Türme stapeln bis +2.
  // Außerdem: der Turm und seine Nachbargebäude sind nicht über Schiffe (von See) angreifbar.
  towerBonus: 1,
  towerRange: 2,
  towerMaxStack: 2,
};

class GameError extends Error {}

function emptyResources() {
  return { holz: 0, stein: 0, nahrung: 0, erz: 0 };
}

function sanitizeAmounts(input) {
  const result = emptyResources();
  if (!input || typeof input !== 'object') return result;
  for (const res of RESOURCES) {
    const n = Number(input[res]);
    if (Number.isInteger(n) && n > 0 && n <= 99) result[res] = n;
  }
  return result;
}

function total(amounts) {
  return RESOURCES.reduce((sum, res) => sum + amounts[res], 0);
}

function canAfford(resources, cost) {
  return RESOURCES.every((res) => resources[res] >= (cost[res] || 0));
}

function emptyStats() {
  return { built: {}, recruited: 0, attacks: 0, attacksWon: 0, defenses: 0, defensesWon: 0, conquered: 0, lost: 0, trades: 0 };
}

function formatAmounts(amounts) {
  return RESOURCES.filter((res) => amounts[res] > 0).map((res) => `${amounts[res]} ${res}`).join(', ');
}

function migrateBuildingTypes(snap) {
  const rename = (type) => LEGACY_BUILDING_TYPES[type] || type;
  for (const tile of snap.tiles || []) if (tile.building) tile.building.type = rename(tile.building.type);
  for (const p of snap.players || []) {
    if (p.stats && p.stats.built) {
      p.stats.built = Object.fromEntries(Object.entries(p.stats.built).map(([type, n]) => [rename(type), n]));
    }
  }
  if (snap.lastBattle) snap.lastBattle.building = rename(snap.lastBattle.building);
  return { ...snap, version: SNAPSHOT_VERSION };
}

class Game {
  constructor(code, rng = Math.random, { clock = REAL_CLOCK } = {}) {
    this.code = code;
    this.rng = rng;
    this.clock = clock;
    this.onChange = () => {}; // Zustand hat sich ohne Spieleraktion geändert (z. B. Host-Übergabe)
    this.onFinished = () => {}; // Partie bis zum Ende gespielt → Datensatz für die Statistik
    this.hostTimer = null;
    this.rematchVotes = new Set();
    this.startedAt = null;
    this.recorded = false;
    this.phase = 'lobby';
    this.players = [];
    this.hostId = null;
    this.tiles = [];
    this.tileIndex = new Map();
    this.round = 0;
    this.victory = { mode: 'punkte', target: 12, roundLimit: 0 };
    this.vote = null; // laufende Abstimmung „Weiterspielen?“
    this.finishReason = null;
    this.winnerId = null;
    this.winnerTeam = null;
    this.teamsEnabled = false;
    this.mapChoice = { kind: 'random', name: MAP_OPTIONS[0].name };
    this.variant = 'klassisch';
    this.attacksLeft = 0;
    this.movesLeft = 0;
    this.lastBattle = null;
    this.currentIndex = 0;
    this.setupQueue = [];
    this.hasRolled = false;
    this.lastRoll = null;
    this.trade = null;
    this.nextTradeId = 1;
    this.log = [];
    this.results = null;
  }

  // ---------- Hilfsfunktionen ----------

  addLog(text) {
    this.log.push(text);
    if (this.log.length > LOG_LIMIT) this.log.shift();
  }

  getPlayer(playerId) {
    const player = this.players.find((p) => p.id === playerId);
    if (!player) throw new GameError('Unbekannter Spieler.');
    return player;
  }

  activePlayers() {
    return this.players.filter((p) => !p.removed);
  }

  // Noch im Spiel: weder entfernt noch besiegt.
  inGame(player) {
    return !player.removed && !player.eliminated;
  }

  // ---------- Teams ----------

  // Ohne Teams ist jeder Spieler sein eigenes „Team“ – so gelten dieselben Regeln für beide Fälle.
  teamOf(playerId) {
    const player = this.players.find((p) => p.id === playerId);
    return this.teamsEnabled && player ? `team:${player.team}` : playerId;
  }

  allies(a, b) {
    return this.teamOf(a) === this.teamOf(b);
  }

  teamMembers(teamKey) {
    return this.players.filter((p) => !p.removed && this.teamOf(p.id) === teamKey);
  }

  teamPoints(teamKey) {
    return this.teamMembers(teamKey).reduce((sum, p) => sum + this.points(p.id), 0);
  }

  // Punkteziel wächst mit der Teamgröße: ein 2er-Team braucht das Doppelte.
  teamTarget(teamKey) {
    return this.victory.target * Math.max(1, this.teamMembers(teamKey).length);
  }

  teamLabel(teamKey) {
    return teamKey.startsWith('team:') ? `Team ${teamKey.slice(5)}` : this.getPlayer(teamKey).name;
  }

  setTeamsEnabled(playerId, payload) {
    if (this.phase !== 'lobby') throw new GameError('Das Spiel läuft bereits.');
    this.requireHost(playerId);
    this.teamsEnabled = !!(payload && payload.enabled);
    if (!this.teamsEnabled) for (const p of this.players) p.team = null;
    this.addLog(this.teamsEnabled ? 'Teams sind an – jeder wählt sein Team.' : 'Teams sind aus.');
  }

  // Jeder wählt sein Team selbst; der Gastgeber kann jeden umsetzen (Veto).
  setTeam(playerId, payload) {
    if (this.phase !== 'lobby') throw new GameError('Das Spiel läuft bereits.');
    if (!this.teamsEnabled) throw new GameError('Teams sind nicht aktiviert.');
    const targetId = (payload && payload.playerId) || playerId;
    if (targetId !== playerId) this.requireHost(playerId);
    const target = this.getPlayer(targetId);
    const team = payload && payload.team;
    if (team !== null && !TEAMS.includes(team)) throw new GameError('Unbekanntes Team.');
    target.team = team;
  }

  // Abwechselnd zwischen den Teams: A1, B1, C1, A2, B2, …
  teamTurnOrder() {
    const byTeam = TEAMS.map((t) => this.players.filter((p) => p.team === t)).filter((list) => list.length);
    const order = [];
    for (let i = 0; order.length < this.players.length; i++) {
      for (const list of byTeam) if (list[i]) order.push(list[i]);
    }
    return order;
  }

  // Bank 2:1 im Team, wenn man selbst und ein Teammitglied je einen Hafen haben.
  hasTeamHarbor(playerId) {
    if (!this.teamsEnabled) return false;
    const owns = (id) => this.tiles.some((t) => t.building && t.building.owner === id && t.building.type === 'hafen');
    return owns(playerId) && this.teamMembers(this.teamOf(playerId)).some((p) => p.id !== playerId && owns(p.id));
  }

  requireHost(playerId) {
    if (playerId !== this.hostId) throw new GameError('Nur der Gastgeber kann das.');
  }

  currentPlayer() {
    if (this.phase === 'setup') return this.players[this.setupQueue[0]];
    if (this.phase === 'main') return this.players[this.currentIndex];
    return null;
  }

  requireTurn(playerId, phase) {
    if (this.phase !== phase) throw new GameError('Diese Aktion ist gerade nicht möglich.');
    if (this.vote) throw new GameError('Erst abstimmen, ob es weitergeht.');
    const current = this.currentPlayer();
    if (!current || current.id !== playerId) throw new GameError('Du bist nicht am Zug.');
    return current;
  }

  requireRolled(playerId) {
    const player = this.requireTurn(playerId, 'main');
    if (!this.hasRolled) throw new GameError('Zuerst würfeln.');
    return player;
  }

  getTile(tileId) {
    const tile = this.tileIndex.get(tileId);
    if (!tile) throw new GameError('Unbekanntes Feld.');
    return tile;
  }

  neighbors(tile) {
    return neighborIds(tile).map((id) => this.tileIndex.get(id)).filter(Boolean);
  }

  ownNeighbors(tile, playerId, predicate) {
    return this.neighbors(tile).some((n) => n.building && n.building.owner === playerId && predicate(n));
  }

  // Landgebäude dürfen neben eigene Landgebäude oder eigene Schiffe – so erreicht man andere Inseln.
  reachableByLand(tile, playerId) {
    return this.ownNeighbors(tile, playerId, (n) => n.terrain !== 'wasser' || n.building.type === 'schiff');
  }

  isPlayable(tile) {
    return tile.terrain !== 'wasser' && tile.terrain !== 'oedland';
  }

  isCoastal(tile) {
    return tile.terrain !== 'wasser' && this.neighbors(tile).some((n) => n.terrain === 'wasser');
  }

  // Start-Dörfer halten Abstand zueinander; ist kein solches Feld mehr frei, entfällt der Abstand.
  startCandidates() {
    const free = this.tiles.filter((t) => !t.building && this.isPlayable(t));
    const spaced = free.filter((t) => this.neighbors(t).every((n) => !n.building));
    return spaced.length ? spaced : free;
  }

  isValidBuild(tile, playerId, type) {
    if (!BUILDINGS[type] || (BUILDINGS[type].conquestOnly && !this.isConquest())) return false;
    if (type === 'stadt') {
      return !!tile.building && tile.building.owner === playerId && tile.building.type === 'dorf';
    }
    if (tile.building) return false;
    switch (type) {
      case 'dorf':
        return this.isPlayable(tile) && this.reachableByLand(tile, playerId);
      case 'hafen':
        return this.isPlayable(tile) && this.isCoastal(tile) && this.reachableByLand(tile, playerId);
      case 'markt':
      case 'monument':
      case 'wachturm':
      case 'limes':
        return tile.terrain !== 'wasser' && this.reachableByLand(tile, playerId);
      case 'schiff':
        return tile.terrain === 'wasser'
          && this.ownNeighbors(tile, playerId, (n) => n.building.type === 'hafen' || n.building.type === 'schiff');
      case 'fischerei':
        return tile.terrain === 'wasser' && this.ownNeighbors(tile, playerId, (n) => n.terrain !== 'wasser');
      default:
        return false;
    }
  }

  validTiles(playerId) {
    const current = this.currentPlayer();
    if (!current || current.id !== playerId) return null;
    if (this.phase === 'setup') {
      return { start: this.startCandidates().map((t) => t.id) };
    }
    if (this.phase === 'main' && this.hasRolled) {
      const result = {};
      for (const type of Object.keys(this.availableBuildings())) {
        result[type] = this.tiles.filter((t) => this.isValidBuild(t, playerId, type)).map((t) => t.id);
      }
      return result;
    }
    return null;
  }

  bankRate(playerId) {
    return this.hasMarkt(playerId) || this.hasTeamHarbor(playerId) ? MARKT_RATE : BANK_RATE;
  }

  hasMarkt(playerId) {
    return this.tiles.some((t) => t.building && t.building.owner === playerId && t.building.type === 'markt');
  }

  points(playerId) {
    const p = this.pointsBreakdown(playerId);
    return p.buildings + p.quarters + p.spread;
  }

  // Punkte aufgeschlüsselt: Gebäude, Viertel-Bonus und Streuungs-Bonus.
  pointsBreakdown(playerId) {
    let buildings = 0;
    const regions = new Set();
    const land = new Set();
    for (const t of this.tiles) {
      if (!t.building || t.building.owner !== playerId) continue;
      buildings += BUILDINGS[t.building.type].points;
      if (t.region) regions.add(t.region);
      if (t.terrain !== 'wasser') land.add(t.id);
    }
    const quarterCount = this.countQuarters(land);
    const tier = POSITION.spread.find((s) => regions.size >= s.regions);
    return {
      buildings,
      quarters: quarterCount * POSITION.quarterPoints,
      quarterCount,
      spread: tier ? tier.points : 0,
      regions: regions.size,
    };
  }

  // Dreiecke aus drei gegenseitig benachbarten Feldern; überlappende Dreiecke zählen einzeln.
  countQuarters(ids) {
    const seen = new Set();
    for (const id of ids) {
      const [q, r] = id.split(',').map(Number);
      for (let i = 0; i < 6; i++) {
        const [dq1, dr1] = HEX_DIRECTIONS[i];
        const [dq2, dr2] = HEX_DIRECTIONS[(i + 1) % 6];
        const b = `${q + dq1},${r + dr1}`;
        const c = `${q + dq2},${r + dr2}`;
        if (ids.has(b) && ids.has(c)) seen.add([id, b, c].sort().join('|'));
      }
    }
    return seen.size;
  }

  // Ertrag eines Gebäudes pro Treffer. Dorf und Hafen: Qualität halbiert (aufgerundet), Stadt: volle Qualität.
  // Felder ohne Qualität (Wasser, ältere Sicherungen) zählen wie normale Felder.
  productionOf(tile) {
    const base = BUILDINGS[tile.building.type].production;
    if (!base) return 0;
    const quality = tile.quality || 2;
    if (tile.building.type === 'stadt') return quality;
    if (tile.building.type === 'dorf' || tile.building.type === 'hafen') return Math.ceil(quality / 2);
    return base;
  }

  // ---------- Lobby ----------

  addPlayer(playerId, rawName) {
    if (this.phase !== 'lobby') throw new GameError('Das Spiel läuft bereits.');
    if (this.players.length >= MAX_PLAYERS) throw new GameError(`Maximal ${MAX_PLAYERS} Spieler.`);
    const name = String(rawName || '').trim().slice(0, 20);
    if (!name) throw new GameError('Bitte einen Namen eingeben.');
    if (this.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      throw new GameError('Dieser Name ist schon vergeben.');
    }
    const usedColors = new Set(this.players.map((p) => p.color));
    const color = COLORS.find((c) => !usedColors.has(c));
    this.players.push({ id: playerId, name, color, resources: emptyResources(), connected: true, removed: false, team: null, stats: emptyStats() });
    if (!this.hostId) this.hostId = playerId;
    this.addLog(`${name} ist beigetreten.`);
  }

  // Computergegner (zum Ausprobieren und für automatisierte Tests). Sie gelten immer als verbunden,
  // können nie Gastgeber sein und stimmen nicht ab; ihre Züge macht server/bot.js.
  addBot(playerId, payload = {}) {
    if (this.phase !== 'lobby') throw new GameError('Das Spiel läuft bereits.');
    this.requireHost(playerId);
    if (this.players.length >= MAX_PLAYERS) throw new GameError(`Maximal ${MAX_PLAYERS} Spieler.`);
    let n = 1;
    while (this.players.some((p) => p.name === `Computer ${n}`)) n++;
    const id = payload.id || `bot-${n}-${Math.floor(this.rng() * 1e9).toString(36)}`;
    this.addPlayer(id, `Computer ${n}`);
    this.getPlayer(id).bot = true;
    return id;
  }

  humans() {
    return this.activePlayers().filter((p) => !p.bot);
  }

  removePlayer(playerId) {
    if (this.phase !== 'lobby') return;
    const index = this.players.findIndex((p) => p.id === playerId);
    if (index === -1) return;
    const [removed] = this.players.splice(index, 1);
    this.addLog(`${removed.name} hat den Raum verlassen.`);
    if (this.hostId === playerId) {
      const next = this.players.find((p) => !p.bot);
      this.hostId = next ? next.id : null;
    }
  }

  setConnected(playerId, connected) {
    const player = this.players.find((p) => p.id === playerId);
    if (!player || player.removed || player.bot) return;
    player.connected = connected;
    if (connected) {
      const host = this.players.find((p) => p.id === this.hostId);
      if (!host || host.removed) this.hostId = player.id;
    } else {
      if (this.hostId === playerId) this.scheduleHostHandover();
      if (this.phase === 'ended') this.maybeRematch();
      this.resolveVote();
    }
  }

  // Nicht sofort übergeben: nach einem Neuladen ist der Gastgeber gleich wieder da.
  scheduleHostHandover() {
    if (this.hostTimer) this.clock.clearTimeout(this.hostTimer);
    this.hostTimer = this.clock.setTimeout(() => {
      this.hostTimer = null;
      const host = this.players.find((p) => p.id === this.hostId);
      if (host && host.connected && !host.removed) return;
      const next = this.humans().find((p) => p.connected);
      if (!next) return;
      this.hostId = next.id;
      this.addLog(`${next.name} ist jetzt Gastgeber.`);
      this.onChange();
    }, HOST_HANDOVER_MS);
  }

  destroy() {
    if (this.hostTimer) this.clock.clearTimeout(this.hostTimer);
    this.hostTimer = null;
  }

  // Gastgeber entfernt einen Spieler. In der Lobby verschwindet er ganz, im Spiel bleiben seine
  // Gebäude stehen und seine Züge werden übersprungen.
  kick(playerId, payload) {
    this.requireHost(playerId);
    const targetId = payload && payload.playerId;
    if (targetId === playerId) throw new GameError('Du kannst dich nicht selbst entfernen.');
    const target = this.players.find((p) => p.id === targetId && !p.removed);
    if (!target) throw new GameError('Spieler nicht gefunden.');
    if (this.phase === 'lobby') {
      this.players.splice(this.players.indexOf(target), 1);
      this.addLog(`${target.name} wurde vom Gastgeber entfernt.`);
      return;
    }
    const wasCurrent = this.currentPlayer() === target;
    target.removed = true;
    target.connected = false;
    this.rematchVotes.delete(target.id);
    if (this.trade && (this.trade.from === target.id || this.trade.to === target.id)) this.trade = null;
    this.addLog(`${target.name} wurde vom Gastgeber entfernt.`);
    if (wasCurrent && this.phase === 'setup') {
      this.advanceSetup();
    } else if (wasCurrent && this.phase === 'main') {
      this.hasRolled = false;
      this.resetTurnLimits();
      this.advanceTurn();
    }
    if (this.phase === 'ended') this.maybeRematch();
    this.resolveVote();
  }

  setVictory(playerId, payload) {
    if (this.phase !== 'lobby') throw new GameError('Das Spiel läuft bereits.');
    this.requireHost(playerId);
    const next = { ...this.victory };
    if (payload.mode !== undefined) {
      const mode = VICTORY_MODES.find((m) => m.id === payload.mode);
      if (!mode || !mode.variants.includes(this.variant)) throw new GameError('Diese Siegbedingung passt nicht zur Spielvariante.');
      next.mode = mode.id;
    }
    if (payload.target !== undefined) {
      if (!TARGET_OPTIONS.includes(Number(payload.target))) throw new GameError('Ungültiges Punkteziel.');
      next.target = Number(payload.target);
    }
    if (payload.roundLimit !== undefined) {
      if (!ROUND_LIMIT_OPTIONS.includes(Number(payload.roundLimit))) throw new GameError('Ungültiges Rundenlimit.');
      next.roundLimit = Number(payload.roundLimit);
    }
    this.victory = next;
  }

  hasPointGoal() {
    return this.victory.mode !== 'vernichtung';
  }

  canEliminate() {
    return this.victory.mode !== 'punkte';
  }

  victoryText() {
    const parts = [];
    if (this.hasPointGoal()) {
      parts.push(this.teamsEnabled ? `${this.victory.target} Punkte je Teammitglied (Teamsumme)` : `${this.victory.target} Punkte`);
    }
    if (this.canEliminate()) parts.push(this.teamsEnabled ? 'alle gegnerischen Teams besiegen' : 'alle Gegner besiegen');
    let text = parts.join(' oder ');
    if (this.victory.roundLimit) text += `, höchstens ${this.victory.roundLimit} Runden`;
    return text;
  }

  setMap(playerId, payload) {
    if (this.phase !== 'lobby') throw new GameError('Das Spiel läuft bereits.');
    this.requireHost(playerId);
    const kind = payload && payload.kind;
    if (kind === 'custom') {
      try {
        const map = validateCustomMap(payload.map);
        this.mapChoice = { kind, name: map.name, tiles: map.tiles };
      } catch (err) {
        if (err instanceof MapError) throw new GameError(err.message);
        throw err;
      }
    } else {
      const option = MAP_OPTIONS.find((o) => o.kind === kind && (kind !== 'preset' || o.id === payload.id));
      if (!option) throw new GameError('Unbekannte Karte.');
      this.mapChoice = { ...option };
    }
    this.addLog(`Karte: ${this.mapChoice.name}.`);
  }

  setVariant(playerId, payload) {
    if (this.phase !== 'lobby') throw new GameError('Das Spiel läuft bereits.');
    this.requireHost(playerId);
    const variant = VARIANTS.find((v) => v.id === (payload && payload.variant));
    if (!variant) throw new GameError('Unbekannte Spielvariante.');
    this.variant = variant.id;
    if (!VICTORY_MODES.find((m) => m.id === this.victory.mode).variants.includes(this.variant)) {
      this.victory = { ...this.victory, mode: this.variant === 'eroberung' ? 'punkte_vernichtung' : 'punkte' };
    }
    this.addLog(`Spielvariante: ${variant.name}.`);
  }

  // Vorschau-Layout für die Lobby (bei Zufallskarten erst beim Start bekannt).
  mapPreview() {
    if (this.mapChoice.kind === 'custom') return this.mapChoice.tiles;
    if (this.mapChoice.kind === 'preset') return PRESETS.find((p) => p.id === this.mapChoice.id).tiles;
    return null;
  }

  // Start aus der Lobby oder – nach Spielende – direkt die nächste Partie (auch ohne alle Stimmen).
  start(playerId) {
    if (this.phase !== 'lobby' && this.phase !== 'ended') throw new GameError('Das Spiel läuft bereits.');
    this.requireHost(playerId);
    this.beginGame();
  }

  dropRemovedPlayers() {
    this.players = this.activePlayers();
  }

  beginGame() {
    const players = this.activePlayers();
    if (players.length < MIN_PLAYERS) throw new GameError(`Mindestens ${MIN_PLAYERS} Spieler nötig.`);

    const tiles = buildBoard(this.mapChoice, this.players.length, this.rng);
    const needed = this.players.length * LAND_PER_PLAYER;
    if (playableCount(tiles) < needed) {
      throw new GameError(`Die Karte ist zu klein: ${this.players.length} Spieler brauchen mindestens ${needed} bebaubare Landfelder.`);
    }
    for (const t of tiles) t.troops = 0;
    this.tiles = tiles;
    this.tileIndex = new Map(this.tiles.map((t) => [t.id, t]));
    this.dropRemovedPlayers();
    if (this.teamsEnabled) {
      if (this.players.some((p) => !p.team)) throw new GameError('Alle Spieler müssen ein Team wählen.');
      if (new Set(this.players.map((p) => p.team)).size < 2) throw new GameError('Es braucht mindestens zwei Teams.');
      this.players = this.teamTurnOrder();
    }
    for (const p of this.players) {
      p.resources = { ...START_RESOURCES };
      p.stats = emptyStats();
      p.eliminated = false;
    }
    Object.assign(this, {
      round: 0, currentIndex: 0, hasRolled: false, lastRoll: null, trade: null, lastBattle: null,
      results: null, recorded: false, startedAt: new Date(this.clock.now()).toISOString(),
      vote: null, finishReason: null, winnerId: null, winnerTeam: null,
    });
    this.rematchVotes.clear();
    this.resetTurnLimits();
    // Schlangenreihenfolge: 1..n, dann n..1 — jeder setzt zwei Start-Dörfer.
    const order = this.players.map((_, i) => i);
    this.setupQueue = [...order, ...order.slice().reverse()];
    this.phase = 'setup';
    this.addLog(`Das Spiel beginnt. Ziel: ${this.victoryText()}. Jeder setzt zwei Start-Dörfer.`);
  }

  // ---------- Aufbauphase ----------

  placeStart(playerId, payload) {
    const player = this.requireTurn(playerId, 'setup');
    const tile = this.getTile(payload && payload.tileId);
    if (!this.startCandidates().includes(tile)) {
      throw new GameError('Start-Dörfer brauchen ein freies Landfeld ohne Nachbargebäude (kein Ödland).');
    }
    tile.building = { type: 'dorf', owner: player.id };
    if (this.isConquest()) tile.troops = 1;
    this.addLog(`${player.name} gründet ein Start-Dorf.`);
    this.setupQueue.shift();
    this.advanceSetup();
  }

  // Entfernte Spieler in der Aufbauphase überspringen; danach beginnt Runde 1.
  advanceSetup() {
    while (this.setupQueue.length && this.players[this.setupQueue[0]].removed) this.setupQueue.shift();
    if (this.setupQueue.length) return;
    this.phase = 'main';
    this.round = 1;
    this.currentIndex = this.players.findIndex((p) => !p.removed);
    this.hasRolled = false;
    this.resetTurnLimits();
    this.addLog(`Runde 1 beginnt. ${this.currentPlayer().name} ist am Zug.`);
  }

  // ---------- Hauptphase ----------

  roll(playerId) {
    const player = this.requireTurn(playerId, 'main');
    if (this.hasRolled) throw new GameError('Du hast schon gewürfelt.');

    const region = Math.floor(this.rng() * 6) + 1;
    const face = TERRAIN_DIE[Math.floor(this.rng() * 6)];
    const gains = {};
    for (const tile of this.tiles) {
      if (!tile.building) continue;
      const production = this.productionOf(tile);
      if (!production) continue;
      let hits;
      if (face === 'stern') {
        hits = tile.region === region ? 2 : 0;
      } else {
        hits = (tile.region === region ? 1 : 0) + (tile.terrain === face ? 1 : 0);
      }
      if (!hits) continue;
      const res = TERRAIN_RESOURCE[tile.terrain];
      const owner = this.getPlayer(tile.building.owner);
      owner.resources[res] += hits * production;
      gains[owner.id] = gains[owner.id] || emptyResources();
      gains[owner.id][res] += hits * production;
    }
    this.hasRolled = true;
    this.lastRoll = { region, face, gains, by: player.id };

    const faceText = face === 'stern' ? 'Stern' : face;
    const gainText = Object.entries(gains)
      .map(([id, amounts]) => `${this.getPlayer(id).name}: ${formatAmounts(amounts)}`)
      .join('; ');
    this.addLog(`${player.name} würfelt Region ${region} / ${faceText}. ${gainText || 'Niemand erhält Rohstoffe.'}`);
  }

  build(playerId, payload) {
    const player = this.requireRolled(playerId);
    const type = payload && payload.type;
    const def = BUILDINGS[type];
    if (!def) throw new GameError('Unbekanntes Gebäude.');
    const tile = this.getTile(payload.tileId);
    if (!this.isValidBuild(tile, playerId, type)) throw new GameError(`Hier kann kein ${def.name} gebaut werden.`);
    if (!canAfford(player.resources, def.cost)) throw new GameError('Nicht genug Rohstoffe.');
    for (const [res, n] of Object.entries(def.cost)) player.resources[res] -= n;
    tile.building = { type, owner: player.id };
    player.stats.built[type] = (player.stats.built[type] || 0) + 1;
    this.addLog(`${player.name} baut ${def.article} ${def.name}.`);
  }

  bankTrade(playerId, payload) {
    const player = this.requireRolled(playerId);
    const give = payload && payload.give;
    const get = payload && payload.get;
    if (!RESOURCES.includes(give) || !RESOURCES.includes(get) || give === get) {
      throw new GameError('Ungültiger Tausch.');
    }
    const rate = this.bankRate(playerId);
    if (player.resources[give] < rate) throw new GameError(`Du brauchst ${rate} ${give}.`);
    player.resources[give] -= rate;
    player.resources[get] += 1;
    player.stats.trades++;
    this.addLog(`${player.name} tauscht mit der Bank ${rate} ${give} gegen 1 ${get}.`);
  }

  proposeTrade(playerId, payload) {
    const player = this.requireRolled(playerId);
    if (this.trade) throw new GameError('Es läuft bereits ein Angebot.');
    const target = this.getPlayer(payload && payload.to);
    if (target.id === player.id) throw new GameError('Du kannst nicht mit dir selbst handeln.');
    const give = sanitizeAmounts(payload.give);
    const want = sanitizeAmounts(payload.want);
    if (total(give) === 0 || total(want) === 0) throw new GameError('Beide Seiten müssen etwas anbieten.');
    if (!canAfford(player.resources, give)) throw new GameError('Du hast nicht genug Rohstoffe.');
    this.trade = { id: this.nextTradeId++, from: player.id, to: target.id, give, want };
    this.addLog(`${player.name} bietet ${target.name} ${formatAmounts(give)} für ${formatAmounts(want)}.`);
  }

  respondTrade(playerId, payload) {
    const trade = this.trade;
    if (!trade || trade.to !== playerId) throw new GameError('Kein Angebot für dich.');
    const from = this.getPlayer(trade.from);
    const to = this.getPlayer(trade.to);
    this.trade = null;
    if (!(payload && payload.accept)) {
      this.addLog(`${to.name} lehnt das Angebot ab.`);
      return;
    }
    if (!canAfford(from.resources, trade.give) || !canAfford(to.resources, trade.want)) {
      this.addLog('Der Handel scheitert: zu wenig Rohstoffe.');
      return;
    }
    for (const res of RESOURCES) {
      from.resources[res] += trade.want[res] - trade.give[res];
      to.resources[res] += trade.give[res] - trade.want[res];
    }
    from.stats.trades++;
    to.stats.trades++;
    this.addLog(`${to.name} nimmt das Angebot von ${from.name} an.`);
  }

  cancelTrade(playerId) {
    if (!this.trade || this.trade.from !== playerId) throw new GameError('Kein eigenes Angebot offen.');
    this.trade = null;
    this.addLog(`${this.getPlayer(playerId).name} zieht das Angebot zurück.`);
  }

  endTurn(playerId) {
    const player = this.requireRolled(playerId);
    this.trade = null;
    this.hasRolled = false;
    this.resetTurnLimits();
    this.addLog(`${player.name} beendet den Zug.`);
    // Punkteziel: gewonnen hat, wer es am Ende des eigenen Zuges erreicht.
    const team = this.teamOf(player.id);
    if (this.hasPointGoal() && this.teamPoints(team) >= this.teamTarget(team)) {
      this.finish('punkte', team);
      return;
    }
    this.advanceTurn();
  }

  // Zum nächsten Spieler, der noch im Spiel ist; nach dem letzten beginnt eine neue Runde.
  advanceTurn() {
    this.trade = null;
    for (let step = 0; step < this.players.length; step++) {
      this.currentIndex++;
      if (this.currentIndex >= this.players.length) {
        this.currentIndex = 0;
        this.round++;
        if (this.victory.roundLimit && this.round > this.victory.roundLimit) {
          this.finish('runden');
          return;
        }
        this.addLog(this.victory.roundLimit
          ? `Runde ${this.round} von ${this.victory.roundLimit} beginnt.`
          : `Runde ${this.round} beginnt.`);
        if (this.isVoteRound(this.round)) this.startVote();
      }
      if (this.inGame(this.players[this.currentIndex])) break;
    }
    this.addLog(`${this.currentPlayer().name} ist am Zug.`);
  }

  // ---------- Abstimmung „Weiterspielen?“ (nur ohne Rundenlimit) ----------

  isVoteRound(round) {
    if (this.victory.roundLimit) return false;
    const after = round - 1; // abgeschlossene Runden
    return after >= VOTE_FIRST_ROUND && (after - VOTE_FIRST_ROUND) % VOTE_INTERVAL === 0;
  }

  startVote() {
    this.vote = { afterRound: this.round - 1, votes: {} };
    this.addLog(`${this.vote.afterRound} Runden gespielt – Abstimmung: weiterspielen oder beenden?`);
  }

  voters() {
    return this.players.filter((p) => this.inGame(p) && p.connected && !p.bot);
  }

  castVote(playerId, payload) {
    if (!this.vote) throw new GameError('Es läuft keine Abstimmung.');
    const player = this.getPlayer(playerId);
    if (!this.inGame(player)) throw new GameError('Du bist nicht mehr im Spiel.');
    const choice = payload && payload.choice;
    if (choice !== 'weiter' && choice !== 'ende') throw new GameError('Ungültige Stimme.');
    this.vote.votes[playerId] = choice;
    this.resolveVote();
  }

  // Entschieden, sobald alle verbundenen Spieler abgestimmt haben: Mehrheit „beenden“ beendet
  // das Spiel nach Punkten, sonst (auch bei Gleichstand) geht es weiter.
  resolveVote() {
    if (!this.vote) return;
    const voters = this.voters();
    if (voters.some((p) => !this.vote.votes[p.id])) return;
    const end = voters.filter((p) => this.vote.votes[p.id] === 'ende').length;
    const goOn = voters.length - end;
    this.vote = null;
    if (end > goOn) {
      this.addLog(`Abstimmung: ${end} zu ${goOn} für Beenden.`);
      this.finish('abstimmung');
    } else {
      this.addLog(`Abstimmung: ${goOn} zu ${end} – es geht weiter.`);
    }
  }

  // ---------- Eroberungs-Variante ----------

  availableBuildings() {
    return Object.fromEntries(Object.entries(BUILDINGS).filter(([, def]) => !def.conquestOnly || this.isConquest()));
  }

  // Verteidigungswert ohne Würfel: bewegliche + stationäre Truppen + Wachturm in der Nähe.
  defenseOf(tile) {
    const owner = tile.building.owner;
    const stationary = CONQUEST.stationary[tile.building.type] || 0;
    const towers = this.tiles.filter((t) => t !== tile && t.building && t.building.owner === owner
      && t.building.type === 'wachturm' && distance(t, tile) <= CONQUEST.towerRange).length;
    const tower = Math.min(towers, CONQUEST.towerMaxStack) * CONQUEST.towerBonus;
    return { troops: tile.troops, stationary, tower };
  }

  // Frühwarnung: Gebäude neben einem eigenen Wachturm (und der Turm selbst) sind nicht von See aus angreifbar.
  isCoastGuarded(tile) {
    const owner = tile.building.owner;
    const isTower = (t) => t.building && t.building.owner === owner && t.building.type === 'wachturm';
    return isTower(tile) || this.neighbors(tile).some(isTower);
  }

  // Ein Limes schützt die eigenen Nachbargebäude: Sie können erst angegriffen werden, wenn der Limes fällt.
  isShielded(tile) {
    if (tile.building.type === 'limes') return false;
    return this.neighbors(tile).some((n) => n.building && n.building.owner === tile.building.owner && n.building.type === 'limes');
  }

  isConquest() {
    return this.variant === 'eroberung';
  }

  resetTurnLimits() {
    this.attacksLeft = this.isConquest() ? CONQUEST.attacksPerTurn : 0;
    this.movesLeft = this.isConquest() ? CONQUEST.movesPerTurn : 0;
  }

  // Truppen stehen nur auf eigenen Landgebäuden.
  isGarrison(tile, playerId) {
    return !!tile.building && tile.building.owner === playerId && tile.terrain !== 'wasser';
  }

  // Truppen dürfen auch auf Gebäude von Teammitgliedern verlegt werden.
  isAllyGarrison(tile, playerId) {
    return !!tile.building && tile.terrain !== 'wasser' && this.allies(tile.building.owner, playerId);
  }

  // Landfelder, die von einem Feld aus erreichbar sind: direkte Nachbarn oder über eine Kette eigener
  // Schiffe bzw. Schiffe von Teammitgliedern.
  reachableFrom(source, playerId) {
    const result = [];
    const visited = new Set([source.id]);
    const queue = [source];
    while (queue.length) {
      const current = queue.shift();
      for (const n of this.neighbors(current)) {
        if (visited.has(n.id)) continue;
        visited.add(n.id);
        if (n.terrain !== 'wasser') result.push(n);
        else if (n.building && n.building.type === 'schiff' && this.allies(n.building.owner, playerId)) queue.push(n);
      }
    }
    return result;
  }

  landBuildingCount(playerId) {
    return this.tiles.filter((t) => this.isGarrison(t, playerId)).length;
  }

  canAttack(source, target, playerId) {
    return !!target.building && target.terrain !== 'wasser' && !this.allies(target.building.owner, playerId)
      && (this.canEliminate() || this.landBuildingCount(target.building.owner) > 1)
      && !this.isShielded(target)
      && this.reachableFrom(source, playerId).includes(target)
      && (!this.isCoastGuarded(target) || this.neighbors(source).includes(target));
  }

  canMove(source, target, playerId) {
    return this.isAllyGarrison(target, playerId) && target.troops < CONQUEST.maxGarrison
      && this.reachableFrom(source, playerId).includes(target);
  }

  requireConquest(playerId) {
    if (!this.isConquest()) throw new GameError('Truppen gibt es nur in der Eroberungs-Variante.');
    return this.requireRolled(playerId);
  }

  requireSource(payload, playerId) {
    const source = this.getTile(payload && payload.from);
    if (!this.isGarrison(source, playerId)) throw new GameError('Wähle ein eigenes Gebäude als Ausgangspunkt.');
    const count = Number(payload.count);
    if (!Number.isInteger(count) || count < 1 || count > source.troops) throw new GameError('Ungültige Truppenzahl.');
    return { source, count };
  }

  recruit(playerId, payload) {
    const player = this.requireConquest(playerId);
    const tile = this.getTile(payload && payload.tileId);
    // Ausgehoben werden Truppen nur in eigenen Städten; verlegen lassen sie sich danach auf jedes Landgebäude.
    if (!this.isGarrison(tile, playerId) || tile.building.type !== 'stadt') {
      throw new GameError('Truppen können nur in eigenen Städten ausgehoben werden.');
    }
    if (tile.troops >= CONQUEST.maxGarrison) throw new GameError(`Maximal ${CONQUEST.maxGarrison} Truppen pro Feld.`);
    if (!canAfford(player.resources, CONQUEST.recruitCost)) throw new GameError('Nicht genug Rohstoffe.');
    for (const [res, n] of Object.entries(CONQUEST.recruitCost)) player.resources[res] -= n;
    tile.troops++;
    player.stats.recruited++;
    this.addLog(`${player.name} rekrutiert eine Truppe.`);
  }

  moveTroops(playerId, payload) {
    const player = this.requireConquest(playerId);
    if (this.movesLeft <= 0) throw new GameError('Keine Verlegung mehr in diesem Zug.');
    const { source, count } = this.requireSource(payload, playerId);
    const target = this.getTile(payload.to);
    if (!this.canMove(source, target, playerId)) throw new GameError('Dorthin können keine Truppen verlegt werden.');
    if (target.troops + count > CONQUEST.maxGarrison) throw new GameError(`Maximal ${CONQUEST.maxGarrison} Truppen pro Feld.`);
    source.troops -= count;
    target.troops += count;
    this.movesLeft--;
    this.addLog(`${player.name} verlegt ${count} Truppe(n).`);
  }

  // Kampf: Angreifer = eingesetzte Truppen + W6, Verteidiger = Truppen + stationäre Truppen + Wachturm + W6.
  // Höhere Summe gewinnt, Gleichstand gewinnt der Verteidiger. Der Verlierer verliert alle beweglichen
  // beteiligten Truppen, der Sieger die Hälfte (aufgerundet) der gegnerischen beweglichen Truppen.
  // Siegt der Angreifer, übernimmt er das Gebäude mit seinen überlebenden Truppen (mindestens eine überlebt).
  attack(playerId, payload) {
    const player = this.requireConquest(playerId);
    if (this.round <= CONQUEST.graceRounds) throw new GameError(`Angriffe sind erst ab Runde ${CONQUEST.graceRounds + 1} erlaubt.`);
    if (this.attacksLeft <= 0) throw new GameError('Keine Angriffe mehr in diesem Zug.');
    const { source, count } = this.requireSource(payload, playerId);
    const target = this.getTile(payload.to);
    if (!this.canAttack(source, target, playerId)) {
      throw new GameError('Dieses Ziel kann nicht angegriffen werden (Reichweite, eigenes oder geschütztes Gebäude).');
    }
    if (!canAfford(player.resources, CONQUEST.attackCost)) throw new GameError('Nicht genug Rohstoffe für den Angriff.');
    for (const [res, n] of Object.entries(CONQUEST.attackCost)) player.resources[res] -= n;
    this.attacksLeft--;

    const defender = this.getPlayer(target.building.owner);
    const defending = target.troops;
    const { stationary, tower } = this.defenseOf(target);
    const attackRoll = Math.floor(this.rng() * 6) + 1;
    const defenseRoll = Math.floor(this.rng() * 6) + 1;
    const attackTotal = count + attackRoll;
    const defenseTotal = defending + stationary + tower + defenseRoll;
    const attackerWins = attackTotal > defenseTotal;

    source.troops -= count;
    let attackerLosses;
    let defenderLosses;
    if (attackerWins) {
      attackerLosses = Math.min(count - 1, Math.ceil(defending / 2));
      defenderLosses = defending;
      target.building.owner = player.id;
      target.troops = count - attackerLosses;
    } else {
      attackerLosses = count;
      defenderLosses = Math.min(defending, Math.ceil(count / 2));
      target.troops -= defenderLosses;
    }

    player.stats.attacks++;
    defender.stats.defenses++;
    if (attackerWins) {
      player.stats.attacksWon++;
      player.stats.conquered++;
      defender.stats.lost++;
    } else {
      defender.stats.defensesWon++;
    }

    const buildingName = BUILDINGS[target.building.type].name;
    this.lastBattle = {
      attacker: player.id, defender: defender.id, tileId: target.id, building: target.building.type,
      attackTroops: count, attackRoll, attackTotal,
      defenseTroops: defending, defenseStationary: stationary, defenseTower: tower, defenseRoll, defenseTotal,
      attackerWins, attackerLosses, defenderLosses,
    };
    this.addLog(attackerWins
      ? `⚔️ ${player.name} erobert ${defender.name}s ${buildingName} (${attackTotal} gegen ${defenseTotal}).`
      : `🛡️ ${defender.name} wehrt den Angriff von ${player.name} ab (${defenseTotal} gegen ${attackTotal}).`);
    if (attackerWins) this.checkElimination(defender);
  }

  // Wer kein Landgebäude mehr hat, ist besiegt; bleibt nur einer übrig, hat er gewonnen.
  checkElimination(player) {
    if (!this.canEliminate() || this.landBuildingCount(player.id) > 0) return;
    player.eliminated = true;
    if (this.trade && (this.trade.from === player.id || this.trade.to === player.id)) this.trade = null;
    this.addLog(`💀 ${player.name} ist besiegt.`);
    const remaining = new Set(this.players.filter((p) => this.inGame(p)).map((p) => this.teamOf(p.id)));
    if (remaining.size === 1) this.finish('vernichtung', [...remaining][0]);
  }

  militaryOptions(playerId) {
    if (!this.isConquest() || this.phase !== 'main' || !this.hasRolled) return null;
    const current = this.currentPlayer();
    if (!current || current.id !== playerId) return null;
    const garrisons = this.tiles.filter((t) => this.isGarrison(t, playerId));
    const canRecruit = canAfford(current.resources, CONQUEST.recruitCost);
    const attackAllowed = this.round > CONQUEST.graceRounds && this.attacksLeft > 0
      && canAfford(current.resources, CONQUEST.attackCost);
    const sources = {};
    for (const source of garrisons) {
      if (source.troops < 1) continue;
      const reachable = this.reachableFrom(source, playerId);
      sources[source.id] = {
        attack: attackAllowed ? reachable.filter((t) => this.canAttack(source, t, playerId)).map((t) => t.id) : [],
        move: this.movesLeft > 0 ? reachable.filter((t) => this.canMove(source, t, playerId)).map((t) => t.id) : [],
      };
    }
    return {
      recruit: canRecruit
        ? garrisons.filter((t) => t.building.type === 'stadt' && t.troops < CONQUEST.maxGarrison).map((t) => t.id)
        : [],
      sources,
    };
  }

  // Ein Mitspieler kann den Zug eines getrennten Spielers überspringen, damit das Spiel weiterläuft.
  forceSkip(playerId) {
    this.getPlayer(playerId);
    const current = this.currentPlayer();
    if (!current || current.connected) throw new GameError('Der aktuelle Spieler ist verbunden.');
    if (this.phase === 'setup') {
      const options = this.startCandidates();
      const tile = options[Math.floor(this.rng() * options.length)];
      this.addLog(`Start-Dorf für ${current.name} wird automatisch gesetzt.`);
      this.placeStart(current.id, { tileId: tile.id });
    } else if (this.phase === 'main') {
      if (!this.hasRolled) this.roll(current.id);
      this.addLog(`Zug von ${current.name} wird übersprungen (nicht verbunden).`);
      this.endTurn(current.id);
    }
  }

  // reason: 'punkte' | 'vernichtung' | 'runden' | 'abstimmung'
  // winnerTeam: Teamschlüssel (ohne Teams die Spieler-ID); fehlt er, gewinnt die höchste (Team-)Punktzahl.
  finish(reason, winnerTeam = null) {
    this.phase = 'ended';
    this.trade = null;
    this.vote = null;
    this.rematchVotes.clear();
    this.finishReason = reason;
    if (!winnerTeam) winnerTeam = this.leadingTeam();
    this.winnerTeam = winnerTeam;
    const rank = (r) => (r.winner ? 0 : r.removed ? 3 : r.eliminated ? 2 : 1);
    this.results = this.players
      .map((p) => ({
        id: p.id, name: p.name, color: p.color, removed: p.removed, eliminated: !!p.eliminated,
        team: this.teamsEnabled ? p.team : null, winner: !p.removed && this.teamOf(p.id) === winnerTeam,
        points: this.points(p.id), resources: total(p.resources), stats: p.stats,
      }))
      .sort((a, b) => rank(a) - rank(b) || b.points - a.points || b.resources - a.resources);
    this.winnerId = this.results[0].id;
    const points = this.teamPoints(winnerTeam);
    const why = {
      punkte: `erreicht ${points} Punkte`,
      vernichtung: 'hat alle Gegner besiegt',
      runden: `liegt nach ${this.victory.roundLimit} Runden mit ${points} Punkten vorn`,
      abstimmung: `liegt bei Spielende mit ${points} Punkten vorn`,
    }[reason];
    this.addLog(`Spielende! ${this.teamLabel(winnerTeam)} ${why}.`);
    if (!this.recorded) {
      this.recorded = true;
      this.onFinished(this.gameRecord());
    }
  }

  // Bei Spielende nach Punkten: Team (bzw. Spieler) mit den meisten Punkten, das noch im Spiel ist.
  leadingTeam() {
    const teams = [...new Set(this.players.filter((p) => this.inGame(p)).map((p) => this.teamOf(p.id)))];
    const resources = (team) => this.teamMembers(team).reduce((sum, p) => sum + total(p.resources), 0);
    teams.sort((a, b) => this.teamPoints(b) - this.teamPoints(a) || resources(b) - resources(a));
    return teams[0] || this.teamOf(this.players[0].id);
  }

  // Datensatz einer beendeten Partie für die Statistik.
  gameRecord() {
    return {
      room: this.code,
      startedAt: this.startedAt,
      endedAt: new Date(this.clock.now()).toISOString(),
      variant: this.variant,
      map: { kind: this.mapChoice.kind, name: this.mapChoice.name },
      victory: { ...this.victory },
      reason: this.finishReason,
      roundsPlayed: this.round,
      winner: this.results[0].name,
      winners: this.results.filter((r) => r.winner).map((r) => r.name),
      teams: this.teamsEnabled,
      players: this.results.map((r) => ({
        name: r.name, points: r.points, resources: r.resources, removed: r.removed, eliminated: r.eliminated,
        team: r.team, bot: !!this.players.find((p) => p.id === r.id)?.bot, stats: r.stats,
      })),
    };
  }

  // ---------- Nach dem Spiel ----------

  // „Nochmal spielen“: Jeder stimmt ab (erneut klicken nimmt die Stimme zurück). Haben alle
  // verbundenen Spieler zugestimmt, startet die nächste Partie mit denselben Einstellungen.
  voteRematch(playerId, payload) {
    if (this.phase !== 'ended') throw new GameError('Gerade nicht möglich.');
    const player = this.getPlayer(playerId);
    if (player.removed) throw new GameError('Du wurdest aus dem Spiel entfernt.');
    if (payload && payload.vote === false) this.rematchVotes.delete(playerId);
    else this.rematchVotes.add(playerId);
    this.maybeRematch();
  }

  maybeRematch() {
    if (this.phase !== 'ended' || this.rematchVotes.size === 0) return;
    const online = this.humans().filter((p) => p.connected);
    if (online.length > 0 && online.every((p) => this.rematchVotes.has(p.id)) && this.activePlayers().length >= MIN_PLAYERS) {
      this.addLog('Alle sind dabei – neue Partie!');
      this.beginGame();
    }
  }

  backToLobby(playerId) {
    if (this.phase !== 'ended') throw new GameError('Erst nach Spielende möglich.');
    this.requireHost(playerId);
    this.dropRemovedPlayers();
    Object.assign(this, {
      phase: 'lobby', tiles: [], tileIndex: new Map(), round: 0, results: null, lastRoll: null, lastBattle: null,
    });
    this.rematchVotes.clear();
    this.addLog('Zurück in der Lobby.');
  }

  // ---------- Sicherung über Neustarts ----------

  snapshot() {
    const fields = [
      'code', 'phase', 'players', 'hostId', 'tiles', 'round', 'victory', 'vote', 'finishReason', 'winnerId', 'winnerTeam', 'teamsEnabled', 'mapChoice', 'variant',
      'attacksLeft', 'movesLeft', 'lastBattle', 'currentIndex', 'setupQueue', 'hasRolled', 'lastRoll',
      'trade', 'nextTradeId', 'log', 'results', 'startedAt', 'recorded',
    ];
    const snap = Object.fromEntries(fields.map((f) => [f, this[f]]));
    return JSON.parse(JSON.stringify({
      ...snap, version: SNAPSHOT_VERSION, savedAt: new Date(this.clock.now()).toISOString(), rematchVotes: [...this.rematchVotes],
    }));
  }

  static restore(snap, rng = Math.random, options = {}) {
    if (!snap || (snap.version !== SNAPSHOT_VERSION && snap.version !== 3)) return null;
    if (snap.version === 3) snap = migrateBuildingTypes(snap);
    const game = new Game(snap.code, rng, options);
    const { version, savedAt, rematchVotes, ...fields } = snap;
    Object.assign(game, fields);
    game.rematchVotes = new Set(rematchVotes || []);
    game.tileIndex = new Map(game.tiles.map((t) => [t.id, t]));
    // Nach dem Neustart ist zunächst niemand verbunden; kommt der Gastgeber nicht zurück, wird übergeben.
    for (const p of game.players) p.connected = !!p.bot;
    game.scheduleHostHandover();
    return game;
  }

  // ---------- Zustand für Clients ----------

  publicState(viewerId) {
    const current = this.currentPlayer();
    return {
      code: this.code,
      phase: this.phase,
      hostId: this.hostId,
      you: viewerId,
      round: this.round,
      victory: this.victory,
      victoryText: this.victoryText(),
      victoryModes: VICTORY_MODES.filter((m) => m.variants.includes(this.variant)).map(({ id, name }) => ({ id, name })),
      targetOptions: TARGET_OPTIONS,
      roundLimitOptions: ROUND_LIMIT_OPTIONS,
      vote: this.vote && {
        afterRound: this.vote.afterRound,
        voted: Object.keys(this.vote.votes),
        yours: this.vote.votes[viewerId] || null,
        voters: this.voters().map((p) => p.id),
      },
      finishReason: this.finishReason,
      winnerId: this.winnerId,
      teamsEnabled: this.teamsEnabled,
      teamOptions: TEAMS,
      teams: this.teamsEnabled ? TEAMS.map((t) => `team:${t}`).filter((key) => this.teamMembers(key).length).map((key) => ({
        id: key.slice(5),
        points: this.teamPoints(key),
        target: this.teamTarget(key),
        members: this.teamMembers(key).map((p) => p.id),
      })) : [],
      mapOptions: MAP_OPTIONS,
      map: { kind: this.mapChoice.kind, id: this.mapChoice.id || null, name: this.mapChoice.name },
      mapPreview: this.phase === 'lobby' ? this.mapPreview() : null,
      variant: this.variant,
      variants: VARIANTS,
      conquest: this.isConquest() ? CONQUEST : null,
      attacksLeft: this.attacksLeft,
      movesLeft: this.movesLeft,
      lastBattle: this.lastBattle,
      military: this.militaryOptions(viewerId),
      currentPlayerId: current ? current.id : null,
      hasRolled: this.hasRolled,
      lastRoll: this.lastRoll,
      trade: this.trade,
      log: this.log,
      results: this.results,
      buildings: this.availableBuildings(),
      rates: { bank: BANK_RATE, markt: MARKT_RATE },
      rematchVotes: [...this.rematchVotes],
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        connected: p.connected,
        bot: !!p.bot,
        removed: p.removed,
        eliminated: !!p.eliminated,
        points: this.points(p.id),
        resourceCount: total(p.resources),
        // Eigene Rohstoffe und die von Teammitgliedern sind sichtbar, alle anderen nur als Summe.
        resources: p.id === viewerId || (this.teamsEnabled && this.allies(p.id, viewerId)) ? p.resources : null,
        hasMarkt: this.hasMarkt(p.id),
        pointsBreakdown: this.pointsBreakdown(p.id),
        team: p.team || null,
        bankRate: this.bankRate(p.id),
      })),
      tiles: this.tiles,
      validTiles: this.validTiles(viewerId),
    };
  }
}

module.exports = { Game, GameError, BUILDINGS, RESOURCES, START_RESOURCES, TERRAIN_DIE, CONQUEST, HOST_HANDOVER_MS, POSITION };
