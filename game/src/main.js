// LANTERNFALL DUELS — a card battler of light and dark lanes.
// Hook: every card you play lights its lane and darkens the others.
// Three lantern lanes hold light 0-3. Damage dealt from a lane gains +light,
// block gained in a dark (light 0) lane is halved, and intent spirits in dark
// lanes hit harder — so every play is also a lighting decision: strike from
// the light, guard the dark.
//
// Content, all generated in code (no assets, no network):
//   1,080-card catalogue = 6 suits x 30 roles x 6 tiers (+ upgraded "+" forms)
//   24 duelists, 3-act campaign (24 nodes: duels/elites/bosses interleaved
//   with Event/Rest/Shop), 60 story events, Ascension 0-10, 48 relics,
//   36 oaths, 12 puzzle duels, 5 modes. FORECAST shows the exact damage /
//   block / light result of the selected card in every lane before you play.
// Controls: 1-7 select a card, Q/W/E play it into a lane, arrows choose the
// forecast lane, Space end turn, C campaign, K codex, V deck viewer, H help.
// Sound is synthesized with WebAudio. Portraits are abstract lantern spirits.

const W = 1280, H = 800;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let viewScale = 1, viewOx = 0, viewOy = 0, dpr = 1;
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  viewScale = Math.min(innerWidth / W, innerHeight / H);
  viewOx = (innerWidth - W * viewScale) / 2;
  viewOy = (innerHeight - H * viewScale) / 2;
}
addEventListener('resize', resize); resize();

// ---------- deterministic RNG ----------
function mulberry(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rng = mulberry(20261218);
const ri = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
const pick = arr => arr[Math.floor(rng() * arr.length)];
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ---------- suits, roles, tiers: the 360-card catalogue ----------
const SUITS = [
  { id: 'ember', name: 'Ember', color: '#ff7a3c', dark: '#7a2d10', glow: '#ffc46b',
    adj: ['Ember', 'Cinder', 'Ashen', 'Blaze', 'Kindled', 'Searing'],
    flavor: 'Burn: foe takes damage each turn.' },
  { id: 'tide', name: 'Tide', color: '#3cb6ff', dark: '#0f3d5c', glow: '#a8e2ff',
    adj: ['Tide', 'Brine', 'Foaming', 'Undertow', 'Lagoon', 'Deepwater'],
    flavor: 'Frost: intent spirits strike softer.' },
  { id: 'thorn', name: 'Thorn', color: '#5fd35f', dark: '#1e4d1e', glow: '#c2f2a8',
    adj: ['Thorn', 'Bramble', 'Mossy', 'Wildwood', 'Briar', 'Verdant'],
    flavor: 'Poison: damage that ignores block.' },
  { id: 'gale', name: 'Gale', color: '#c9d6ff', dark: '#3a4470', glow: '#ffffff',
    adj: ['Gale', 'Zephyr', 'Squall', 'Highwind', 'Cyclone', 'Whistling'],
    flavor: 'Swift: draw cards, strike twice.' },
  { id: 'stone', name: 'Stone', color: '#e0b36a', dark: '#5c431c', glow: '#ffe3ae',
    adj: ['Stone', 'Granite', 'Bastion', 'Onyx', 'Quarry', 'Ironbound'],
    flavor: 'Ward: negate the next hit entirely.' },
  { id: 'moon', name: 'Moon', color: '#c99aff', dark: '#442a66', glow: '#ecd9ff',
    adj: ['Moon', 'Umbral', 'Eclipse', 'Starlit', 'Nocturne', 'Pale'],
    flavor: 'Weak and vulnerable bend every number.' },
];
// Role template: cost/value scale with tier; fx describes the extra effect.
const ROLES = [
  { id: 'striker', noun: 'Striker', kind: 'attack', cost: t => (t <= 2 ? 1 : t <= 4 ? 2 : 3),
    value: t => 4 + t * 3, text: (v) => `Deal ${v} to the lane spirit. Overflow hits the duelist.` },
  { id: 'guardian', noun: 'Guardian', kind: 'block', cost: t => (t <= 3 ? 1 : 2),
    value: t => 5 + t * 3, text: (v) => `Gain ${v} block. Halved in a dark lane.` },
  { id: 'hexer', noun: 'Hexer', kind: 'hex', cost: t => (t <= 3 ? 1 : 2),
    value: t => 2 + t, text: (v, s) => `Apply ${v} ${s.id === 'thorn' ? 'poison' : s.id === 'tide' ? 'frost' : 'burn'} (+ lane light).` },
  { id: 'mender', noun: 'Mender', kind: 'mend', cost: t => (t <= 2 ? 1 : 2),
    value: t => 3 + t * 2, text: (v) => `Heal ${v} life and gain ${Math.ceil(v / 2)} block.` },
  { id: 'swift', noun: 'Swiftwing', kind: 'swift', cost: t => 1,
    value: t => 2 + t * 2, text: (v, s, t) => `Deal ${v} damage. Draw ${t >= 4 ? 2 : 1} card${t >= 4 ? 's' : ''}.` },
  { id: 'warden', noun: 'Warden', kind: 'ward', cost: t => (t <= 3 ? 1 : 2),
    value: t => 4 + t * 2, text: (v, s, t) => `Gain ${v} block, ${t >= 3 ? 2 : 1} ward (negates a hit).` },
  { id: 'duelist', noun: 'Duelist', kind: 'duel', cost: t => (t <= 3 ? 1 : 2),
    value: t => 3 + t * 3, text: (v, s, t) => `Deal ${v}. Apply ${1 + Math.floor(t / 3)} weak (foes hit softer).` },
  { id: 'sage', noun: 'Sage', kind: 'sage', cost: t => (t <= 2 ? 0 : 1),
    value: t => 1 + Math.floor(t / 2), text: (v, s, t) => `Draw ${1 + Math.floor(t / 2)}. ${t >= 4 ? 'Gain 1 ember.' : 'Lights lane twice.'}` },
  { id: 'pyre', noun: 'Pyre Herald', kind: 'pyre', cost: t => (t <= 3 ? 2 : 3),
    value: t => 2 + t * 2, text: (v) => `Deal ${v} to EVERY intent spirit. Exhaust.` },
  { id: 'colossus', noun: 'Colossus', kind: 'colossus', cost: t => (t <= 2 ? 2 : 3),
    value: t => 9 + t * 4, text: (v, s, t) => `Deal ${v} damage. ${t >= 5 ? 'Gain 8 block. ' : ''}Exhaust.` },
];
// Second wave of roles (v2): ten more ways a lantern card can bend the
// light/dark economy. Snuffed intent spirits return to your hand as Echoes.
const ROLES2 = [
  { id: 'echo', noun: 'Echo Spirit', kind: 'echo', cost: t => 1,
    value: t => 3 + t * 2, text: (v) => `ECHO: deal ${v} + twice lane light.` },
  { id: 'leech', noun: 'Leech', kind: 'leech', cost: t => (t <= 3 ? 1 : 2),
    value: t => 3 + t * 2, text: (v) => `Deal ${v} + lane light. Heal half the damage dealt.` },
  { id: 'rally', noun: 'Rally', kind: 'rally', cost: t => 1,
    value: t => 4 + t * 2, text: (v) => `Gain ${v} block. Draw 1 card.` },
  { id: 'shatter', noun: 'Shatter', kind: 'shatter', cost: t => 2,
    value: t => 5 + t * 2, text: (v) => `Deal ${v}. DOUBLE in a dark lane.` },
  { id: 'kindler', noun: 'Kindler', kind: 'kindle', cost: t => 0,
    value: t => 1 + t, text: (v) => `Gain 1 ember. Heal ${v} life. Exhaust.` },
  { id: 'thornwall', noun: 'Thornwall', kind: 'thornwall', cost: t => (t <= 3 ? 1 : 2),
    value: t => 5 + t * 2, text: (v, s, t) => `Gain ${v} block. Apply ${2 + t} poison.` },
  { id: 'gust', noun: 'Gust', kind: 'gust', cost: t => 1,
    value: t => 2 + t, text: (v) => `Deal ${v} to EVERY intent spirit. Draw 1.` },
  { id: 'mirror', noun: 'Mirror Adept', kind: 'mirrorcard', cost: t => 1,
    value: t => 3 + t * 2, text: (v) => `Deal ${v} + lane light. Gain block equal to twice the light.` },
  { id: 'oathkeeper', noun: 'Oathkeeper', kind: 'oathcard', cost: t => 1,
    value: t => 4 + t * 2, text: (v) => `Gain ${v} block. Advance your Oath by 1.` },
  { id: 'bearer', noun: 'Lanternbearer', kind: 'bearer', cost: t => 1,
    value: t => 2 + t * 2, text: (v) => `Deal ${v}. Light EVERY lane +1.` },
];
const TIER_NAMES = ['Spark', 'Kindled', 'Bright', 'Radiant', 'Blazing', 'Eternal'];
const CATALOGUE = [];
for (let si = 0; si < SUITS.length; si++) {
  for (let ro = 0; ro < ROLES.length; ro++) {
    for (let tier = 1; tier <= 6; tier++) {
      const suit = SUITS[si], role = ROLES[ro];
      const value = role.value(tier) + (suit.id === 'ember' && role.kind === 'attack' ? 1 : 0)
        + (suit.id === 'stone' && role.kind === 'block' ? 2 : 0);
      CATALOGUE.push({
        id: si * 60 + ro * 6 + (tier - 1), suit, role, tier,
        name: `${suit.adj[tier - 1]} ${role.noun}`,
        epithet: TIER_NAMES[tier - 1],
        cost: role.cost(tier), value,
        kind: role.kind,
        exhaust: role.kind === 'pyre' || role.kind === 'colossus',
        text: role.text(value, suit, tier),
      });
    }
  }
}
// Append the second wave: ids 360..719, so the catalogue doubles to 720
// cards (6 suits x 20 roles x 6 tiers) without renumbering the first wave.
for (let si = 0; si < SUITS.length; si++) {
  for (let ro = 0; ro < ROLES2.length; ro++) {
    for (let tier = 1; tier <= 6; tier++) {
      const suit = SUITS[si], role = ROLES2[ro];
      const value = role.value(tier);
      CATALOGUE.push({
        id: 360 + si * 60 + ro * 6 + (tier - 1), suit, role, tier,
        name: `${suit.adj[tier - 1]} ${role.noun}`,
        epithet: TIER_NAMES[tier - 1],
        cost: role.cost(tier), value,
        kind: role.kind,
        exhaust: role.kind === 'kindle',
        text: role.text(value, suit, tier),
      });
    }
  }
}
// Third wave of roles (v3): forecast/chain/curse/blessing/sacrifice economy.
const ROLES3 = [
  { id: 'seer', noun: 'Seer', kind: 'seer', cost: t => 1,
    value: t => 2 + t, text: (v, s, t) => `SEER: draw ${1 + Math.floor(t / 2)}, FORESIGHT +${2 + t}, block = twice lane light.` },
  { id: 'chainblade', noun: 'Chainblade', kind: 'chain', cost: t => 1,
    value: t => 4 + t * 2, text: (v) => `Deal ${v} + lane light. CHAIN +3 per same-suit card before it.` },
  { id: 'cursebrand', noun: 'Cursebrand', kind: 'curse', cost: t => 1,
    value: t => 5 + t * 3, text: (v, s, t) => `CURSE: deal ${v} + lane light, lose ${2 + Math.floor(t / 2)} life. Exhaust.` },
  { id: 'blessing', noun: 'Blessing', kind: 'blessing', cost: t => (t <= 3 ? 1 : 2),
    value: t => 4 + t * 2, text: (v) => `BLESSING: heal ${v}, gain ${Math.ceil(v / 2)} block and 1 ward.` },
  { id: 'sacrifice', noun: 'Sacrifice', kind: 'sacrifice', cost: t => 0,
    value: t => 7 + t * 3, text: (v, s, t) => `SACRIFICE: lose ${3 + Math.floor(t / 2)} life, deal ${v} + lane light, gain 1 ember. Exhaust.` },
  { id: 'alchemist', noun: 'Alchemist', kind: 'alchemist', cost: t => 1,
    value: t => 3 + t * 2, text: (v) => `Deal ${v} + half your block (spend that block), + lane light.` },
  { id: 'timekeeper', noun: 'Timekeeper', kind: 'timekeeper', cost: t => 1,
    value: t => 2 + t * 2, text: (v) => `Gain ${v} block, draw 1, +1 ember next turn.` },
  { id: 'pilgrim', noun: 'Pilgrim', kind: 'pilgrim', cost: t => 1,
    value: t => 3 + t * 2, text: (v) => `Deal ${v} + lane light. Every lane's light becomes this lane's light.` },
  { id: 'stormcaller', noun: 'Stormcaller', kind: 'storm', cost: t => 2,
    value: t => 4 + t * 2, text: (v) => `Deal ${v} to EVERY spirit. CHAIN +3/same-suit card.` },
  { id: 'gravekeeper', noun: 'Gravekeeper', kind: 'grave', cost: t => 1,
    value: t => 3 + t * 2, text: (v) => `Deal ${v} + lane light. Heal 2 per exhausted card (max 8).` },
];
for (let si = 0; si < SUITS.length; si++) {
  for (let ro = 0; ro < ROLES3.length; ro++) {
    for (let tier = 1; tier <= 6; tier++) {
      const suit = SUITS[si], role = ROLES3[ro];
      const value = role.value(tier);
      CATALOGUE.push({
        id: 720 + si * 60 + ro * 6 + (tier - 1), suit, role, tier,
        name: `${suit.adj[tier - 1]} ${role.noun}`,
        epithet: TIER_NAMES[tier - 1],
        cost: role.cost(tier), value,
        kind: role.kind,
        exhaust: role.kind === 'curse' || role.kind === 'sacrifice',
        text: role.text(value, suit, tier),
      });
    }
  }
}
// Upgraded ("+") forms: a deck entry id + 10000 is the upgraded version of
// that catalogue card — same cost, value +50% (+2), regenerated rules text.
const UPG = 10000;
const upgradedCache = new Map();
const isUpgraded = id => id >= UPG;
const baseId = id => (id >= UPG ? id - UPG : id);
function upgradedCard(id) {
  if (!upgradedCache.has(id)) {
    const b = CATALOGUE[id - UPG];
    const value = b.value + Math.ceil(b.value * 0.5) + 2;
    upgradedCache.set(id, { ...b, id, upgraded: true, name: b.name + '+', value,
      text: b.role.text(value, b.suit, b.tier) }); // UPGRADED + label + name+ mark it
  }
  return upgradedCache.get(id);
}
const echoCardId = (suitId, atk) => {
  const si = Math.max(0, SUITS.findIndex(s => s.id === suitId));
  const tier = clamp(Math.ceil(atk / 3), 1, 6);
  return 360 + si * 60 + (tier - 1); // ROLES2[0] is the Echo Spirit
};

// ---------- 36 Oath contracts: one objective per duel, heal on completion ----------
const OATH_KINDS = [
  ['snuff', 'Snuff {n} intent spirits', n => 2 + n],
  ['blazing', 'Play {n} cards into a blazing lane', n => 1 + n],
  ['played', 'Play {n} cards this duel', n => 5 + n * 2],
  ['dark', 'Strike from a dark lane {n} times', n => 1 + n],
  ['echoes', 'Claim {n} Echoes into your hand', n => 1 + n],
  ['swift', 'Win by turn {n}', n => 8 - n],
];
const OATH_NAMES = ['Wick Oath', 'Dusk Contract', 'Festival Vow', 'Ember Pledge', 'Night Covenant', 'Lantern Promise'];
const OATHS = [];
for (let k = 0; k < OATH_KINDS.length; k++) {
  for (let n = 0; n < 6; n++) {
    const [kind, tpl, target] = OATH_KINDS[k];
    OATHS.push({ id: k * 6 + n, kind, name: `${OATH_NAMES[k]} ${['I', 'II', 'III', 'IV', 'V', 'VI'][n]}`,
      target: target(n), text: tpl.replace('{n}', target(n)) });
  }
}
const cardById = id => (id >= UPG ? upgradedCard(id) : CATALOGUE[id]);
function randomCardId(minTier, maxTier) {
  const pool = CATALOGUE.filter(c => c.tier >= minTier && c.tier <= maxTier);
  return pool[Math.floor(rng() * pool.length)].id;
}

// ---------- 24 duelists ----------
const DUELIST_NAMES = [
  ['Mothkeeper Lio', 'ember', 'Her moths feed on your brightest lane.'],
  ['Sister Brine', 'tide', 'She drowns lanterns one tide at a time.'],
  ['Old Briar', 'thorn', 'Roots remember every duel.'],
  ['Kite-Runner Asha', 'gale', 'Faster than the wind she rides.'],
  ['Bastion Bram', 'stone', 'A wall that learned to duel.'],
  ['Veil of Noon', 'moon', 'She duels at the hour shadows vanish.'],
  ['Cinder Abbot', 'ember', 'BOSS — his pyre relights itself.'],
  ['The Drowned Bell', 'tide', 'It tolls under black water.'],
  ['Thornmother', 'thorn', 'BOSS — every thorn is a promise.'],
  ['Storm Herald Vey', 'gale', 'Thunder arrives after she does.'],
  ['Quarry Saint', 'stone', 'Carved from the last mountain.'],
  ['Eclipse Sovereign', 'moon', 'FINAL BOSS — she owns the dark.'],
  ['Lantern Thief Pip', 'gale', 'Steals light, sells it back.'],
  ['Widow of Wicks', 'ember', 'Trims wicks. And duelists.'],
  ['Fog Fisher Nan', 'tide', 'Casts nets where lanes go dark.'],
  ['Hedge Knight Rue', 'thorn', 'Sworn to the bramble court.'],
  ['Anvil Poet', 'stone', 'Every verse lands like a hammer.'],
  ['Star Counter Ilo', 'moon', 'Counts stars. Subtracts duelists.'],
  ['Ash Cartographer', 'ember', 'Maps fires that have not happened.'],
  ['Reef Diver Senn', 'tide', 'Duels by held breath.'],
  ['Mossback Giant', 'thorn', 'Slow, green, inevitable.'],
  ['Cyclone Cantor', 'gale', 'Sings the roof off the night.'],
  ['Onyx Confessor', 'stone', 'Hears confessions. Keeps the stones.'],
  ['Pale Archivist', 'moon', 'Files duelists under "dark".'],
];
const suitById = id => SUITS.find(s => s.id === id);
const DUELISTS = DUELIST_NAMES.map(([name, suitId, ability], i) => ({
  idx: i, name, suit: suitById(suitId), ability,
  boss: i === 6 || i === 8 || i === 11,
  baseHp: 34 + i * 4 + (i === 6 || i === 8 ? 26 : i === 11 ? 48 : 0),
  atk: 4 + Math.floor(i / 2),
  handSize: 4 + (i % 3),
}));
// 3-act campaign: 24 nodes. Each act interleaves duels/elite/boss with
// Event, Rest and Shop nodes. Duelist indices reference DUELISTS.
const ACT_NAMES = ['ACT I — FIRST LIGHTING', 'ACT II — THE DROWNED ROAD', 'ACT III — ECLIPSE COURT'];
const MAP_NODES = [
  // Act I
  { type: 'duel', foe: 0 }, { type: 'event' }, { type: 'duel', foe: 1 },
  { type: 'elite', foe: 12 }, { type: 'rest' }, { type: 'duel', foe: 2 },
  { type: 'shop' }, { type: 'boss', foe: 6 },
  // Act II
  { type: 'duel', foe: 3 }, { type: 'event' }, { type: 'duel', foe: 4 },
  { type: 'elite', foe: 13 }, { type: 'rest' }, { type: 'duel', foe: 5 },
  { type: 'shop' }, { type: 'boss', foe: 8 },
  // Act III
  { type: 'duel', foe: 7 }, { type: 'event' }, { type: 'duel', foe: 9 },
  { type: 'elite', foe: 14 }, { type: 'rest' }, { type: 'duel', foe: 10 },
  { type: 'shop' }, { type: 'boss', foe: 11 },
];
const CAMPAIGN_NODES = MAP_NODES; // 24 nodes across 3 acts
const nodeAct = i => Math.floor(i / 8) + 1;
const ACT_SCALE = [1, 1.1, 1.22];
const ASCENSIONS = [
  'Ascension 0 — the road as written.',
  'Ascension 1 — foes +6% life.', 'Ascension 2 — foes +12% life.',
  'Ascension 3 — foes +18% life, +1 ATK.', 'Ascension 4 — foes +24% life, +1 ATK.',
  'Ascension 5 — foes +30% life, +1 ATK, foe hand +1.',
  'Ascension 6 — foes +36% life, +2 ATK, foe hand +1.',
  'Ascension 7 — foes +42% life, +2 ATK, foe hand +1.',
  'Ascension 8 — foes +48% life, +2 ATK, Heart lane starts dimmer.',
  'Ascension 9 — foes +54% life, +3 ATK, Heart lane starts dimmer.',
  'Ascension 10 — foes +60% life, +3 ATK, foe hand +1, dim start. The full dark.',
];

// ---------- 60 story events: real choices, real effects ----------
const EVENT_PLACES = ['The Sunken Shrine', 'A Moth Market', 'The Wickwrights Hollow', 'Bellfounders Yard',
  'The Paper Bridge', 'A Drowned Observatory', 'The Thorn Tollhouse', 'Lanternfall Steps',
  'The Ash Library', 'A Festival of Masks', 'The Salt Chapel', 'The Last Ferry'];
const EVENT_FIGURES = ['a one-eyed lamplighter', 'twin bell-ringers', 'a moth in a waistcoat',
  'the Widow of Wicks herself', 'a drowned cartographer', 'three arguing statues',
  'a child selling bottled dawn', 'an old duelist with no shadow', 'a fox wearing spectacles',
  'the keeper of lost lanterns'];
const EVENT_THEMES = ['The Offering Bowl', 'A Bargain in the Dark', 'The Unlit Door', 'What the River Kept',
  'A Debt of Light'];
const EVENTS = [];
for (let i = 0; i < 60; i++) {
  const place = EVENT_PLACES[i % 12], figure = EVENT_FIGURES[(i * 3 + 1) % 10];
  const theme = EVENT_THEMES[Math.floor(i / 12)];
  const tier = 1 + Math.floor(i / 20); // events deepen by act
  const patterns = [
    [{ label: `Rest by the shrine light — heal ${14 + tier * 4} life`, fx: 'heal', amt: 14 + tier * 4 },
     { label: 'Offer 8 life to the bowl — gain a random relic', fx: 'relicForHp', amt: 8 },
     { label: 'Search the offering boxes — gain 35 gold', fx: 'gold', amt: 35 }],
    [{ label: `Draft a tier ${tier + 1} card from their satchel`, fx: 'card', amt: tier + 1 },
     { label: 'Let them reforge a card — upgrade a random deck card (+)', fx: 'upgrade', amt: 0 },
     { label: 'Take the cursed lantern — gain a relic, add a Curse card', fx: 'relicCurse', amt: 0 }],
    [{ label: 'Ask for cleansing — remove a Curse card (or heal 10)', fx: 'removeCurse', amt: 10 },
     { label: 'Train through the night — +6 max life, lose 10 gold', fx: 'maxHp', amt: 6 },
     { label: 'Sell a story of your duels — gain 45 gold', fx: 'gold', amt: 45 }],
    [{ label: 'Bleed on the contract — lose 6 life, gain an upgraded (+) card', fx: 'upgradedCard', amt: 6 },
     { label: `Share their meal — heal ${10 + tier * 3} life`, fx: 'heal', amt: 10 + tier * 3 },
     { label: 'Accept their blessing — add a Blessing card to your deck', fx: 'blessingCard', amt: tier + 1 }],
    [{ label: 'Pay 30 gold for the locked relic case', fx: 'relicForGold', amt: 30 },
     { label: 'Endure the rite — lose 5 life, upgrade a random card (+)', fx: 'upgradeForHp', amt: 5 },
     { label: 'Walk away whistling — gain 20 gold from a grateful moth', fx: 'gold', amt: 20 }],
    [{ label: 'Take the heavy purse — gain 60 gold, add a Curse card', fx: 'goldCurse', amt: 60 },
     { label: 'Burn a weak card in their brazier — thin your deck by 1', fx: 'thinDeck', amt: 0 },
     { label: `Meditate on the forecast — heal ${8 + tier * 3}, gain a Seer card`, fx: 'seerHeal', amt: 8 + tier * 3 }],
  ];
  EVENTS.push({
    id: i, title: `${place}: ${theme}`,
    text: `At ${place.toLowerCase()} you meet ${figure}. The lanterns here burn ${['low and blue', 'too bright to look at', 'backwards, somehow', 'with a sound like rain', 'in perfect silence'][i % 5]}. They offer you a choice, and the dark leans in to listen.`,
    choices: patterns[i % 6],
  });
}

// ---------- 48 relics ----------
const RELIC_DEFS = [
  ['First Wick', '+6 max life, heal 6', { maxHp: 6 }],
  ['Twin Flames', 'Start each duel with lane 2 lit (light 2)', { startLight: 1 }],
  ['Ember Purse', '+1 energy on turn 1', { firstEnergy: 1 }],
  ['Paper Shield', 'Start each duel with 8 block', { startBlock: 8 }],
  ['Moth Charm', 'Draw +1 card on turn 1', { firstDraw: 1 }],
  ['Glass Lantern', 'Damage from light-3 lanes +2', { brightBonus: 2 }],
  ['Darkwood Frame', 'Block in dark lanes is not halved', { darkBlock: 1 }],
  ['Thorn Locket', 'Foe starts each duel with 3 poison', { foePoison: 3 }],
  ['Cinder Bell', 'Foe starts each duel with 3 burn', { foeBurn: 3 }],
  ['Frost Bead', 'Intent spirits start frosted (-2 ATK)', { foeFrost: 2 }],
  ['Ward Sigil', 'Start each duel with 1 ward', { startWard: 1 }],
  ['Kindled Heart', 'Heal 4 after every victory', { winHeal: 4 }],
  ['Oil Flask', '+1 energy every third turn', { thirdEnergy: 1 }],
  ['Wide Wick', 'Hand size +1 every turn', { handPlus: 1 }],
  ['Mirror Shard', 'First attack each duel strikes twice at half', { mirror: 1 }],
  ['Stone Knot', 'Block no longer expires between turns (half kept)', { keepBlock: 1 }],
  ['Moon Dial', 'Weak you apply lasts +1', { weakPlus: 1 }],
  ['Gale Ribbon', 'Swift cards draw +1 extra', { swiftDraw: 1 }],
  ['Sage Incense', 'Sage cards also gain 4 block', { sageBlock: 4 }],
  ['Pyre Coal', 'Pyre cards deal +3', { pyreBonus: 3 }],
  ['Colossus Chip', 'Colossus cards cost 1 less', { colossusCheap: 1 }],
  ['Mender Thread', 'Mending heals +3', { mendBonus: 3 }],
  ['Hexer Ink', 'Hexes apply +2', { hexBonus: 2 }],
  ['Duelist Glove', 'Duelist cards apply +1 weak', { duelWeak: 1 }],
  ['Warden Oath', 'Ward cards grant +1 ward', { wardPlus: 1 }],
  ['Guardian Bell', 'Guardian cards gain +4 block', { guardBonus: 4 }],
  ['Striker Edge', 'Striker cards deal +2', { strikerBonus: 2 }],
  ['Lantern Oil', 'Lighting a lane also gains 2 block', { lightBlock: 2 }],
  ['Night Lens', 'Foes in dark lanes no longer hit harder', { nightLens: 1 }],
  ['Dawn Primer', 'All lanes start at light 1', { dawnLight: 1 }],
  ['Ember Crown', '+10 max life', { maxHp: 10 }],
  ['Tide Pearl', 'Heal 2 at the start of each turn', { turnHeal: 2 }],
  ['Thorn Seed', 'Poison ticks +1 harder', { poisonPlus: 1 }],
  ['Burning Page', 'Burn ticks +1 harder', { burnPlus: 1 }],
  ['Frost Mirror', 'Frost also weakens the duelist', { frostWeak: 1 }],
  ['Vulnerable Mark', 'Foe starts vulnerable (+50% damage taken)', { foeVuln: 2 }],
  ['Second Wick', '+1 energy when below half life', { desperate: 1 }],
  ['Relic of Roads', 'Draft rewards offer 4 cards', { draftPlus: 1 }],
  ['Coin of Dusk', 'Victory also heals 2 per lane lit', { duskHeal: 1 }],
  ['Iron Wick', 'Take 1 less damage from every hit', { armor: 1 }],
  ['Paper Moth', 'Exhausted cards draw 1', { exhaustDraw: 1 }],
  ['Sparrow Charm', '0-cost cards also gain 2 block', { freeBlock: 2 }],
  ['Deep Reservoir', 'Draw +1 when your hand empties', { emptyDraw: 1 }],
  ['Twin Lanterns', 'Playing a card lights its lane +1 extra', { doubleLight: 1 }],
  ['Eclipse Coin', 'Dark-lane attacks deal +3', { darkStrike: 3 }],
  ['Radiant Core', 'Light-3 lanes heal you 1 at turn start', { radiantHeal: 1 }],
  ['Last Match', 'Survive a fatal hit once per duel at 1 life', { lastMatch: 1 }],
  ['Archive Key', 'See the foe hand count +2 cards revealed', { reveal: 2 }],
];
const RELICS = RELIC_DEFS.map(([name, text, fx], i) => ({ id: i, name, text, fx }));

// ---------- 12 puzzle duels: win this turn ----------
const PUZZLES = [];
for (let i = 0; i < 12; i++) {
  PUZZLES.push({
    name: `Puzzle ${i + 1}: ${['First Light', 'Guard the Dark', 'Two Lanes', 'Overflow', 'Burning Question', 'Frostbite', 'The Dark Hits Back', 'Wardens Dilemma', 'Pyre Logic', 'Colossus Steps', 'Eclipse Math', 'Last Lantern'][i]}`,
    foeHp: 14 + i * 4, energy: 3 + Math.floor(i / 4),
    light: [[1, 0, 0], [0, 2, 0], [2, 0, 2], [3, 1, 0], [0, 0, 3], [1, 1, 1], [0, 3, 0], [2, 2, 0], [0, 1, 3], [3, 0, 3], [0, 0, 0], [2, 0, 1]][i],
    hint: 'Win this turn. Light a lane before you strike from it.',
  });
}

// ---------- audio (synthesized, no assets) ----------
let audioCtx = null, muted = false;
function beep(freq, dur = 0.12, type = 'sine', gain = 0.05, slide = 0) {
  if (muted) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime, o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(audioCtx.destination); o.start(t); o.stop(t + dur);
  } catch (e) { /* audio is optional */ }
}
const sfx = {
  play: () => beep(520, 0.1, 'triangle', 0.05, 240),
  hit: () => beep(160, 0.16, 'sawtooth', 0.045, -70),
  block: () => beep(300, 0.12, 'square', 0.03, 60),
  hurt: () => beep(110, 0.22, 'sawtooth', 0.06, -40),
  draw: () => beep(700, 0.06, 'sine', 0.025, 120),
  win: () => { beep(523, 0.18, 'triangle', 0.06); setTimeout(() => beep(784, 0.28, 'triangle', 0.06), 140); },
  lose: () => beep(220, 0.5, 'triangle', 0.06, -140),
  select: () => beep(880, 0.05, 'sine', 0.02),
};

// ---------- game state ----------
const G = {
  screen: 'title', // title | battle | campaign | victory | defeat | draft | help | puzzles
  mode: 'campaign', // campaign | gauntlet | endless | puzzle | daily
  seed: 20261218,
  node: 0, campaignDone: 0, streak: 0, puzzleIdx: 0, puzzlesDone: 0,
  playerHp: 72, playerMaxHp: 72, block: 0, energy: 3, maxEnergy: 3,
  deck: [], hand: [], drawPile: [], discard: [], exhausted: [],
  relics: [], sel: -1, hover: -1, mouseX: -1, mouseY: -1,
  turn: 1, light: [1, 2, 1], lanesPlayed: [[], [], []],
  foe: null, foeHp: 40, foeMaxHp: 40, foeHand: 5, intents: [null, null, null],
  pStatus: {}, fStatus: {}, log: [], floaters: [], shake: 0, flashLane: -1, flashT: 0,
  rewardCards: [], rewardRelic: null, draftPicks: 0, draftPool: [],
  lastMatchUsed: false, mirrorUsed: false, msg: '', msgT: 0,
  oath: null, oathProgress: 0, oathDone: false, snuffed: 0, echoesClaimed: 0,
  blazingPlays: 0, darkStrikes: 0, cardsThisDuel: 0, oathsKept: 0,
  ascension: 0, gold: 60, forecastLane: 1, chainSuit: null, chainCount: 0,
  foresight: 0, nextEnergy: 0, event: null, shopItems: [], lastEventResult: '',
  prevScreen: 'title', act: 1, nodeType: 'duel', elite: false,
  foeAtkBonus: 0, foeLabel: '', currentDuelOpts: null, upgradesDone: 0, eventsDone: 0,
  stats: { played: 0, damage: 0, blocked: 0, duelsWon: 0 },
};
const LANES = ['West Lantern', 'Heart Lantern', 'East Lantern'];
function relicFx(key) {
  let v = 0;
  for (const id of G.relics) v += RELICS[id].fx[key] || 0;
  return v;
}
function logLine(s) { G.log.unshift(s); G.log = G.log.slice(0, 4); }
function floater(x, y, text, color) { G.floaters.push({ x, y, text, color, t: 0 }); }
function say(s) { G.msg = s; G.msgT = 2.6; if (statusEl) statusEl.textContent = s; }

function starterDeck() {
  const d = [];
  // 20 cards: a readable spread of suits/roles at tiers 1-2.
  const recipe = [
    [0, 0, 1], [0, 0, 2], [3, 0, 1], [4, 0, 1], [1, 1, 1], [4, 1, 2], [5, 1, 1],
    [0, 2, 1], [2, 2, 1], [1, 3, 1], [3, 4, 1], [3, 4, 2], [5, 6, 1], [2, 6, 2],
    [4, 5, 1], [5, 7, 1], [0, 8, 1], [4, 9, 1], [1, 0, 2], [2, 1, 1],
  ];
  for (const [si, ro, tier] of recipe) d.push(si * 60 + ro * 6 + (tier - 1));
  d.push(720 + 0 * 60 + 0 * 6 + 0); // Ember Seer tier 1 (FORESIGHT)
  d.push(720 + 3 * 60 + 1 * 6 + 0); // Gale Chainblade tier 1 (CHAIN)
  return d; // 22 cards
}
function newRun(mode, seed) {
  G.mode = mode; G.seed = seed; rng = mulberry(seed);
  G.node = 0; G.campaignDone = 0; G.streak = 0; G.puzzlesDone = 0;
  G.playerMaxHp = 72; G.playerHp = 72;
  G.deck = starterDeck(); G.relics = [];
  G.gold = 60; G.upgradesDone = 0; G.eventsDone = 0; G.act = 1; G.nodeType = 'duel';
  G.stats = { played: 0, damage: 0, blocked: 0, duelsWon: 0 };
}
function makeIntent(duelist, lane) {
  const spiritNames = ['Wick Wraith', 'Lantern Moth', 'Ash Sprite', 'Fog Hound', 'Thorn Imp', 'Bell Ghost', 'Cinder Fox', 'Tide Serpent', 'Stone Gargoyle', 'Moon Bat'];
  const hp = 6 + duelist.atk + ri(0, 6) + (duelist.boss ? 8 : 0);
  return {
    name: pick(spiritNames), suit: duelist.suit, lane,
    hp, maxHp: hp, atk: Math.max(2, duelist.atk + (G.foeAtkBonus || 0) + ri(-1, 2)),
  };
}
// ---------- deck services: upgrade / curse / relic / gold ----------
function healPlayer(n) { const a = Math.min(n, G.playerMaxHp - G.playerHp); G.playerHp += a; return a; }
function upgradeRandomCard() {
  const idxs = G.deck.map((id, i) => i).filter(i => !isUpgraded(G.deck[i]));
  if (!idxs.length) return null;
  const i = idxs[Math.floor(rng() * idxs.length)];
  G.deck[i] += UPG; G.upgradesDone++;
  return cardById(G.deck[i]).name;
}
function removeCurseCard() {
  const i = G.deck.findIndex(id => cardById(id).kind === 'curse');
  if (i < 0) return null;
  const name = cardById(G.deck[i]).name; G.deck.splice(i, 1); return name;
}
function addCurseCard() {
  const id = 720 + ri(0, 5) * 60 + 2 * 6 + ri(0, 2); // a Cursebrand, tier 1-3
  G.deck.push(id); return cardById(id).name;
}
function gainRandomRelic() {
  const unowned = RELICS.filter(r => !G.relics.includes(r.id));
  if (!unowned.length) { G.gold += 40; return '40 gold (all relics owned)'; }
  const r = pick(unowned); G.relics.push(r.id);
  if (r.fx.maxHp) { G.playerMaxHp += r.fx.maxHp; healPlayer(r.fx.maxHp); }
  return r.name;
}
function applyEventChoice(choice) {
  let msg = '';
  const loseHp = n => { G.playerHp = Math.max(1, G.playerHp - n); };
  switch (choice.fx) {
    case 'heal': msg = `Healed ${healPlayer(choice.amt)} life (now ${G.playerHp}/${G.playerMaxHp}).`; break;
    case 'gold': G.gold += choice.amt; msg = `Gained ${choice.amt} gold (now ${G.gold}).`; break;
    case 'relicForHp': loseHp(choice.amt); msg = `Lost ${choice.amt} life, gained relic: ${gainRandomRelic()}.`; break;
    case 'relicCurse': msg = `Gained relic: ${gainRandomRelic()}. Curse added: ${addCurseCard()} (deck ${G.deck.length}).`; break;
    case 'relicForGold':
      if (G.gold >= choice.amt) { G.gold -= choice.amt; msg = `Paid ${choice.amt} gold, gained relic: ${gainRandomRelic()}.`; }
      else msg = `Not enough gold (${G.gold}/${choice.amt}) — they shrug and sell you tea instead: healed ${healPlayer(6)}.`;
      break;
    case 'card': { const id = randomCardId(choice.amt, choice.amt + 1); G.deck.push(id); msg = `Drafted ${cardById(id).name} into your deck (${G.deck.length} cards).`; break; }
    case 'upgradedCard': loseHp(choice.amt); { const id = randomCardId(2, 4) + UPG; G.deck.push(id); G.upgradesDone++; msg = `Lost ${choice.amt} life, gained upgraded ${cardById(id).name} (deck ${G.deck.length}).`; } break;
    case 'blessingCard': { const id = 720 + ri(0, 5) * 60 + 3 * 6 + (choice.amt - 1); G.deck.push(id); msg = `Added ${cardById(id).name} to your deck (${G.deck.length} cards).`; break; }
    case 'seerHeal': { const id = 720 + ri(0, 5) * 60 + 0 * 6 + 1; G.deck.push(id); msg = `Healed ${healPlayer(choice.amt)} and added ${cardById(id).name} (deck ${G.deck.length}).`; } break;
    case 'upgrade': { const n = upgradeRandomCard(); msg = n ? `Upgraded ${n} — stronger numbers, same cost.` : `Nothing left to upgrade — healed ${healPlayer(10)} instead.`; break; }
    case 'upgradeForHp': loseHp(choice.amt); { const n = upgradeRandomCard(); msg = n ? `Lost ${choice.amt} life, upgraded ${n}.` : `Lost ${choice.amt} life; all cards already upgraded, healed ${healPlayer(8)}.`; } break;
    case 'removeCurse': { const n = removeCurseCard(); msg = n ? `Curse removed: ${n} burns away (deck ${G.deck.length}).` : `No curse to cleanse — healed ${healPlayer(choice.amt)} instead.`; break; }
    case 'maxHp': G.gold = Math.max(0, G.gold - 10); G.playerMaxHp += choice.amt; healPlayer(choice.amt); msg = `+${choice.amt} max life (now ${G.playerHp}/${G.playerMaxHp}), gold ${G.gold}.`; break;
    case 'goldCurse': G.gold += choice.amt; msg = `Gained ${choice.amt} gold (now ${G.gold}). Curse added: ${addCurseCard()}.`; break;
    case 'thinDeck': {
      const idxs = G.deck.map((id, i) => i).filter(i => cardById(G.deck[i]).tier <= 2);
      if (idxs.length && G.deck.length > 12) { const i = idxs[Math.floor(rng() * idxs.length)]; const n = cardById(G.deck[i]).name; G.deck.splice(i, 1); msg = `Burned ${n} — deck thinned to ${G.deck.length} cards.`; }
      else msg = `Deck already lean — healed ${healPlayer(8)} instead.`;
      break; }
    default: msg = 'Nothing happens. The dark shrugs.';
  }
  G.lastEventResult = msg; logLine(msg); say(msg);
  return msg;
}
function enterNode(i) {
  G.mode = 'campaign'; G.node = i; G.act = nodeAct(i);
  const node = MAP_NODES[i]; G.nodeType = node.type; G.elite = node.type === 'elite';
  if (!G.deck.length) { const a = G.ascension; newRun('campaign', 20261218); G.ascension = a; G.node = i; G.act = nodeAct(i); G.nodeType = node.type; G.elite = node.type === 'elite'; }
  if (G.playerHp <= 0) G.playerHp = G.playerMaxHp;
  if (node.type === 'event') {
    G.event = EVENTS[(i * 7 + G.eventsDone * 13 + 3) % EVENTS.length];
    G.screen = 'event'; say(`${G.event.title} — choose.`);
  } else if (node.type === 'rest') { G.screen = 'rest'; say('Rest site: heal, upgrade a card (+), or remove a curse.'); }
  else if (node.type === 'shop') {
    const priceMul = 1 + G.ascension * 0.05;
    G.shopItems = [
      { type: 'card', id: randomCardId(2, 4), price: Math.round(55 * priceMul), sold: false },
      { type: 'upgraded', id: randomCardId(2, 4) + UPG, price: Math.round(90 * priceMul), sold: false },
      { type: 'relic', price: Math.round(110 * priceMul), sold: false },
      { type: 'heal', amt: 25, price: Math.round(40 * priceMul), sold: false },
      { type: 'upgrade', price: Math.round(60 * priceMul), sold: false },
      { type: 'removeCurse', price: Math.round(50 * priceMul), sold: false },
    ];
    G.screen = 'shop'; say(`Lantern shop — you have ${G.gold} gold.`);
  } else {
    startDuel(node.foe, { act: G.act, elite: node.type === 'elite', boss: node.type === 'boss', nodeType: node.type });
  }
}
function advanceNode() {
  G.campaignDone = Math.max(G.campaignDone, G.node + 1);
  if (G.node + 1 >= MAP_NODES.length) {
    G.screen = 'campaign';
    say('Campaign complete — all 3 acts cleared, the Eclipse Sovereign beaten. Raise Ascension or replay any node.');
    return;
  }
  enterNode(G.node + 1);
}
function startDuel(duelistIdx, opts = {}) {
  const d = DUELISTS[duelistIdx % DUELISTS.length];
  G.foe = d;
  G.currentDuelOpts = { ...opts };
  G.act = opts.act || G.act || 1;
  G.nodeType = opts.nodeType || (d.boss ? 'boss' : 'duel');
  G.elite = !!opts.elite;
  // Act + Ascension + Elite scaling: the same duelist is a different fight
  // in Act III on Ascension 10 than in Act I on Ascension 0.
  const asc = G.mode === 'campaign' ? G.ascension : 0;
  const actScale = G.mode === 'campaign' ? ACT_SCALE[G.act - 1] : 1;
  const scale = (opts.scale || 1) * actScale * (opts.elite ? 1.2 : 1) * (1 + asc * 0.06);
  G.foeAtkBonus = (G.mode === 'campaign' ? (G.act - 1) : 0) + Math.floor(asc / 3) + (opts.elite ? 2 : 0);
  G.foeLabel = `${opts.elite ? 'ELITE ' : ''}${d.name}${G.mode === 'campaign' ? ` · Act ${['I', 'II', 'III'][G.act - 1]}` : ''}${asc ? ` · Asc ${asc}` : ''}`;
  G.foeMaxHp = Math.round((opts.foeHp || d.baseHp) * scale);
  G.foeHp = G.foeMaxHp;
  G.foeHand = d.handSize + (asc >= 5 ? 1 : 0);
  G.chainSuit = null; G.chainCount = 0; G.foresight = 0; G.nextEnergy = 0; G.forecastLane = 1;
  G.turn = 1; G.sel = -1;
  G.light = opts.light ? [...opts.light] : [1, 2, 1];
  if (G.mode === 'campaign' && G.ascension >= 8 && !opts.light) G.light[1] = Math.min(G.light[1], 1);
  if (relicFx('dawnLight')) G.light = G.light.map(v => Math.max(v, 1));
  if (relicFx('startLight')) G.light[1] = Math.max(G.light[1], 2);
  G.lanesPlayed = [[], [], []];
  G.block = relicFx('startBlock');
  G.pStatus = { ward: relicFx('startWard') };
  G.fStatus = { burn: relicFx('foeBurn'), poison: relicFx('foePoison'), frost: relicFx('foeFrost'), vuln: relicFx('foeVuln') };
  G.lastMatchUsed = false; G.mirrorUsed = false;
  G.oath = OATHS[ri(0, OATHS.length - 1)]; G.oathProgress = 0; G.oathDone = false;
  G.snuffed = 0; G.echoesClaimed = 0; G.blazingPlays = 0; G.darkStrikes = 0; G.cardsThisDuel = 0;
  G.drawPile = shuffle([...G.deck]);
  G.hand = []; G.discard = []; G.exhausted = [];
  G.intents = [0, 1, 2].map(l => (l === 1 || rng() < 0.75) ? makeIntent(d, l) : null);
  if (!G.intents.some(Boolean)) G.intents[1] = makeIntent(d, 1);
  beginTurn(true);
  G.screen = 'battle';
  logLine(`Duel vs ${d.name}. ${d.ability}`);
  say(`Duel vs ${d.name} — light a lane, then strike from it.`);
}
function drawCards(n) {
  for (let i = 0; i < n; i++) {
    if (G.hand.length >= 9) return;
    if (!G.drawPile.length) {
      if (!G.discard.length) return;
      G.drawPile = shuffle(G.discard); G.discard = [];
      logLine('Discard shuffled back into the deck.');
    }
    G.hand.push(G.drawPile.pop()); sfx.draw();
  }
}
function beginTurn(first = false) {
  if (!first) G.turn++;
  G.maxEnergy = 3;
  G.chainSuit = null; G.chainCount = 0;
  G.energy = G.maxEnergy + (G.nextEnergy || 0)
    + (G.turn === 1 ? relicFx('firstEnergy') : 0)
    + (G.turn % 3 === 0 ? relicFx('thirdEnergy') : 0)
    + (relicFx('desperate') && G.playerHp < G.playerMaxHp / 2 ? 1 : 0);
  G.nextEnergy = 0;
  if (G.mode === 'puzzle' && first) G.energy = PUZZLES[G.puzzleIdx].energy;
  if (!first) {
    G.block = relicFx('keepBlock') ? Math.floor(G.block / 2) : 0;
    if (relicFx('turnHeal')) G.playerHp = Math.min(G.playerMaxHp, G.playerHp + relicFx('turnHeal'));
    if (relicFx('radiantHeal')) {
      const lit = G.light.filter(v => v >= 3).length;
      if (lit) G.playerHp = Math.min(G.playerMaxHp, G.playerHp + lit);
    }
  }
  const drawN = 5 + relicFx('handPlus') + (first ? relicFx('firstDraw') : 0);
  if (first && G.mode === 'puzzle') {
    // Fixed puzzle hand: strong, readable, exactly enough if lit well.
    const p = G.puzzleIdx;
    G.hand = [0 * 60 + 0 * 6 + 2, 3 * 60 + 4 * 6 + 1, 4 * 60 + 1 * 6 + 1,
      0 * 60 + 9 * 6 + 1, 5 * 60 + 6 * 6 + 2, 2 * 60 + 2 * 6 + (p % 3)].slice(0, 5 + Math.floor(p / 6));
    G.drawPile = G.drawPile.filter(id => !G.hand.includes(id));
  } else {
    drawCards(drawN - (first ? 0 : Math.min(2, G.hand.length)));
    if (!first && G.hand.length < 5) drawCards(5 - G.hand.length);
  }
  G.sel = -1;
}
function cardCost(card) {
  let c = card.cost;
  if (card.kind === 'colossus') c -= relicFx('colossusCheap');
  return Math.max(0, c);
}
function updateOath() {
  if (!G.oath || G.oathDone) return;
  const o = G.oath;
  G.oathProgress = o.kind === 'snuff' ? G.snuffed
    : o.kind === 'blazing' ? G.blazingPlays
    : o.kind === 'played' ? G.cardsThisDuel
    : o.kind === 'dark' ? G.darkStrikes
    : o.kind === 'echoes' ? G.echoesClaimed
    : G.oathProgress; // swift oaths resolve on victory
  if (o.kind !== 'swift' && G.oathProgress >= o.target) {
    G.oathDone = true;
    say(`Oath kept: ${o.text}. Heal 10 on victory.`);
    logLine(`Oath kept (${o.name}): heal 10 on victory.`);
  }
}
function damageFoe(amount, lane, sourceName) {
  // Intent spirit in the lane soaks damage first; overflow hits the duelist.
  let dmg = amount;
  if (G.fStatus.vuln > 0) dmg = Math.round(dmg * 1.5);
  const spirit = G.intents[lane];
  if (spirit && spirit.hp > 0) {
    const dealt = Math.min(spirit.hp, dmg);
    spirit.hp -= dealt; dmg -= dealt;
    floater(laneX(lane), 250, `-${dealt}`, '#ffd76b');
    if (spirit.hp <= 0) {
      logLine(`${spirit.name} snuffed out in ${LANES[lane]}.`);
      G.intents[lane] = null;
      G.snuffed++;
      // ECHO: the snuffed spirit returns to your hand as an Echo card.
      if (G.hand.length < 9 && G.screen === 'battle') {
        const eid = echoCardId(spirit.suit.id, spirit.atk);
        G.hand.push(eid); G.echoesClaimed++;
        floater(laneX(lane), 210, 'ECHO +1', spirit.suit.glow);
        logLine(`${spirit.name} returns as ${cardById(eid).name} in your hand.`);
        say(`Echo claimed: ${cardById(eid).name} joins your hand.`);
      }
      updateOath();
    }
  }
  if (dmg > 0) {
    G.foeHp -= dmg; G.stats.damage += dmg;
    floater(330, 60, `-${dmg}`, '#ff8a6b');
  }
  sfx.hit(); G.shake = Math.max(G.shake, 4);
  if (sourceName) logLine(sourceName);
  checkEnd();
}
function gainBlock(amount, lane, preLight = null) {
  let b = amount;
  const dark = (preLight != null ? preLight : G.light[lane]) === 0;
  if (dark && !relicFx('darkBlock')) b = Math.ceil(b / 2);
  G.block += b; G.stats.blocked += b;
  floater(300, 462, `+${b} block`, '#9fd0ff');
  sfx.block();
  return b;
}
// ---------- FORECAST: exact result of a card in a lane, before playing ----------
// Mirrors playCard's arithmetic (light change, chain, foresight, relics,
// vulnerable, dark-lane block halving, spirit snuff + Echo, overflow).
const DAMAGE_KINDS = ['attack', 'swift', 'duel', 'echo', 'leech', 'shatter',
  'mirrorcard', 'bearer', 'colossus', 'pyre', 'gust', 'chain', 'curse',
  'sacrifice', 'alchemist', 'pilgrim', 'storm', 'grave'];
function forecastFor(handIdx, lane) {
  if (handIdx < 0 || handIdx >= G.hand.length) return null;
  const card = cardById(G.hand[handIdx]);
  const cost = cardCost(card), v = card.value;
  const preLight = G.light[lane];
  const lightGain = 1 + relicFx('doubleLight') + (card.kind === 'sage' && card.tier < 4 ? 1 : 0);
  const light = clamp(preLight + lightGain, 0, 3);
  const lightAfter = G.light.map((x, l) => l === lane ? light : clamp(x - 1, 0, 3));
  if (card.kind === 'bearer') for (let l = 0; l < 3; l++) lightAfter[l] = clamp(lightAfter[l] + 1, 0, 3);
  if (card.kind === 'pilgrim') for (let l = 0; l < 3; l++) lightAfter[l] = light;
  const chainBonus = (card.kind === 'chain' || card.kind === 'storm')
    && G.chainSuit === card.suit.id ? G.chainCount * 3 : 0;
  const isDamage = DAMAGE_KINDS.includes(card.kind);
  const foresightBonus = isDamage ? G.foresight : 0;
  let raw = 0, blockRaw = 0, heal = 0, draw = 0, lifeLoss = 0, energyGain = 0;
  const notes = [];
  switch (card.kind) {
    case 'attack': raw = v + light + relicFx('strikerBonus') + (light >= 3 ? relicFx('brightBonus') : 0) + (preLight === 0 ? relicFx('darkStrike') : 0); break;
    case 'block': blockRaw = v + relicFx('guardBonus'); break;
    case 'hex': { const amt = v + light + relicFx('hexBonus');
      notes.push(`${card.suit.id === 'thorn' ? 'poison' : card.suit.id === 'tide' ? 'frost' : 'burn'} +${amt}`); break; }
    case 'mend': heal = v + relicFx('mendBonus'); blockRaw = Math.ceil(v / 2); break;
    case 'swift': raw = v + light; draw = (card.tier >= 4 ? 2 : 1) + relicFx('swiftDraw'); break;
    case 'ward': blockRaw = v; notes.push(`ward +${(card.tier >= 3 ? 2 : 1) + relicFx('wardPlus')}`); break;
    case 'duel': raw = v + light; notes.push(`weak +${1 + Math.floor(card.tier / 3) + relicFx('duelWeak') + relicFx('weakPlus')}`); break;
    case 'sage': draw = 1 + Math.floor(card.tier / 2); if (card.tier >= 4) energyGain += 1;
      if (relicFx('sageBlock')) notes.push(`block +${relicFx('sageBlock')}`); break;
    case 'pyre': raw = v + relicFx('pyreBonus') + light; notes.push('hits EVERY spirit'); break;
    case 'colossus': raw = v + light; if (card.tier >= 5) blockRaw = 8; break;
    case 'echo': raw = v + light * 2; break;
    case 'leech': raw = v + light; heal = Math.ceil((raw + foresightBonus) / 2); break;
    case 'rally': blockRaw = v; draw = 1; break;
    case 'shatter': raw = preLight === 0 ? v * 2 : v + light; if (preLight === 0) notes.push('SHATTER dark x2'); break;
    case 'kindle': energyGain += 1; heal = v; break;
    case 'thornwall': blockRaw = v; notes.push(`poison +${2 + card.tier}`); break;
    case 'gust': raw = v + light; draw = 1; notes.push('hits EVERY spirit'); break;
    case 'mirrorcard': raw = v + light; blockRaw = light * 2; break;
    case 'oathcard': blockRaw = v; notes.push('Oath +1'); break;
    case 'bearer': raw = v; notes.push('all lanes +1 light'); break;
    case 'seer': draw = 1 + Math.floor(card.tier / 2); blockRaw = light * 2;
      notes.push(`FORESIGHT +${2 + card.tier}`); break;
    case 'chain': raw = v + light + chainBonus; if (chainBonus) notes.push(`CHAIN x${G.chainCount} +${chainBonus}`); break;
    case 'curse': raw = v + light; lifeLoss = 2 + Math.floor(card.tier / 2); notes.push(`lose ${lifeLoss} life, exhaust`); break;
    case 'blessing': heal = v; blockRaw = Math.ceil(v / 2); notes.push('ward +1'); break;
    case 'sacrifice': raw = v + light; lifeLoss = 3 + Math.floor(card.tier / 2); energyGain += 1;
      notes.push(`lose ${lifeLoss} life, +1 ember, exhaust`); break;
    case 'alchemist': raw = v + Math.floor(G.block / 2) + light; notes.push(`spend ${Math.floor(G.block / 2)} block`); break;
    case 'timekeeper': blockRaw = v; draw = 1; notes.push('+1 ember next turn'); break;
    case 'pilgrim': raw = v + light; notes.push(`all lanes light = ${light}`); break;
    case 'storm': raw = v + chainBonus; notes.push('hits EVERY spirit');
      if (chainBonus) notes.push(`CHAIN x${G.chainCount} +${chainBonus}`); break;
    case 'grave': raw = v + light; heal = Math.min(8, G.exhausted.length * 2);
      notes.push(`heal ${heal} (${G.exhausted.length} exhausted)`); break;
  }
  if (foresightBonus) { raw += foresightBonus; notes.push(`FORESIGHT +${foresightBonus}`); }
  const mirrorRaw = (card.kind === 'attack' && relicFx('mirror') && !G.mirrorUsed) ? Math.ceil(raw / 2) : 0;
  if (mirrorRaw) notes.push(`Mirror +${mirrorRaw}`);
  const vulnMul = x => (G.fStatus.vuln > 0 ? Math.round(x * 1.5) : x);
  const damage = isDamage ? vulnMul(raw) + (mirrorRaw ? vulnMul(mirrorRaw) : 0) : 0;
  if (isDamage && G.fStatus.vuln > 0) notes.push('vulnerable x1.5');
  const aoe = ['pyre', 'gust', 'storm'].includes(card.kind);
  const spirit = G.intents[lane];
  let snuff = false, overflow = 0, spiritHpAfter = spirit ? spirit.hp : null, echoes = 0;
  if (isDamage && !aoe) {
    if (spirit) {
      snuff = damage >= spirit.hp;
      spiritHpAfter = Math.max(0, spirit.hp - damage);
      overflow = Math.max(0, damage - spirit.hp);
      if (snuff) echoes = 1;
    } else overflow = damage;
  }
  if (aoe && isDamage) {
    echoes = G.intents.filter((sp, l) => sp && vulnMul(l === lane ? raw : Math.max(0, raw - foresightBonus - (card.kind === 'storm' ? 0 : light))) >= sp.hp).length;
    if (echoes) notes.push(`snuffs ${echoes} spirit${echoes > 1 ? 's' : ''} +Echo`);
  }
  let block = blockRaw ? (preLight === 0 && !relicFx('darkBlock') ? Math.ceil(blockRaw / 2) : blockRaw) : 0;
  if (blockRaw && preLight === 0 && !relicFx('darkBlock')) notes.push('dark lane: block halved');
  block += relicFx('lightBlock') + (cost === 0 ? relicFx('freeBlock') : 0)
    + (card.kind === 'sage' ? relicFx('sageBlock') : 0);
  const healActual = Math.min(heal, G.playerMaxHp - G.playerHp + lifeLoss);
  const handSpace = 9 - (G.hand.length - 1) + (echoes ? 1 : 0);
  const drawActual = Math.min(draw, Math.max(0, handSpace), G.drawPile.length + G.discard.length + 1);
  return {
    cardName: card.name, kind: card.kind, lane, cost, affordable: cost <= G.energy,
    damage, rawDamage: raw, block, heal: healActual, draw: drawActual, lifeLoss,
    energyAfter: G.energy - cost + energyGain,
    lightBefore: [...G.light], lightAfter, preLight, light,
    snuff, overflow, spiritHpAfter, spiritHp: spirit ? spirit.hp : null,
    foeHpAfter: Math.max(0, G.foeHp - overflow), echoes, chainBonus, foresightBonus,
    notes, aoe,
  };
}
function playCard(handIdx, lane) {
  if (G.screen !== 'battle' || handIdx < 0 || handIdx >= G.hand.length) return false;
  const card = cardById(G.hand[handIdx]);
  const cost = cardCost(card);
  if (cost > G.energy) { say(`Not enough ember: ${card.name} costs ${cost}, you have ${G.energy}.`); return false; }
  const preLight = G.light[lane];
  const chainBonus = (card.kind === 'chain' || card.kind === 'storm')
    && G.chainSuit === card.suit.id ? G.chainCount * 3 : 0;
  const foresightBonus = DAMAGE_KINDS.includes(card.kind) ? G.foresight : 0;
  if (foresightBonus) G.foresight = 0;
  G.energy -= cost;
  G.hand.splice(handIdx, 1);
  G.sel = -1; G.stats.played++;
  // THE HOOK: light this lane, darken the others.
  const lightGain = 1 + relicFx('doubleLight') + (card.kind === 'sage' && card.tier < 4 ? 1 : 0);
  G.light[lane] = clamp(G.light[lane] + lightGain, 0, 3);
  for (let l = 0; l < 3; l++) if (l !== lane) G.light[l] = clamp(G.light[l] - 1, 0, 3);
  G.flashLane = lane; G.flashT = 0.45;
  G.lanesPlayed[lane].push(card.id);
  if (relicFx('lightBlock')) G.block += relicFx('lightBlock');
  if (cost === 0 && relicFx('freeBlock')) G.block += relicFx('freeBlock');
  const light = G.light[lane];
  const v = card.value;
  G.cardsThisDuel++;
  if (light >= 3) G.blazingPlays++;
  if (preLight === 0 && DAMAGE_KINDS.includes(card.kind)) G.darkStrikes++;
  // CHAIN tracking: consecutive same-suit cards this turn build the combo.
  if (G.chainSuit === card.suit.id) G.chainCount++; else { G.chainSuit = card.suit.id; G.chainCount = 1; }
  sfx.play();
  logLine(`Played ${card.name} into ${LANES[lane]} (light ${light}).`);
  switch (card.kind) {
    case 'attack': {
      let dmg = v + light + relicFx('strikerBonus') + foresightBonus
        + (light >= 3 ? relicFx('brightBonus') : 0)
        + (preLight === 0 ? relicFx('darkStrike') : 0);
      damageFoe(dmg, lane, `${card.name} strikes for ${dmg} (value ${v} + light ${light}).`);
      if (relicFx('mirror') && !G.mirrorUsed && G.screen === 'battle') {
        G.mirrorUsed = true; damageFoe(Math.ceil(dmg / 2), lane, 'Mirror Shard echoes the strike.');
      }
      break;
    }
    case 'block': gainBlock(v + relicFx('guardBonus'), lane, preLight); break;
    case 'hex': {
      const amt = v + light + relicFx('hexBonus');
      const key = card.suit.id === 'thorn' ? 'poison' : card.suit.id === 'tide' ? 'frost' : 'burn';
      G.fStatus[key] = (G.fStatus[key] || 0) + amt;
      if (key === 'frost' && relicFx('frostWeak')) G.fStatus.weak = (G.fStatus.weak || 0) + 1;
      floater(430, 60, `${key} +${amt}`, card.suit.color);
      break;
    }
    case 'mend': {
      const heal = v + relicFx('mendBonus');
      G.playerHp = Math.min(G.playerMaxHp, G.playerHp + heal);
      floater(180, 462, `+${heal} life`, '#8affa8');
      gainBlock(Math.ceil(v / 2), lane, preLight);
      break;
    }
    case 'swift': {
      damageFoe(v + light + foresightBonus, lane, `${card.name} darts for ${v + light + foresightBonus}.`);
      drawCards((card.tier >= 4 ? 2 : 1) + relicFx('swiftDraw'));
      break;
    }
    case 'ward': {
      gainBlock(v, lane, preLight);
      G.pStatus.ward = (G.pStatus.ward || 0) + (card.tier >= 3 ? 2 : 1) + relicFx('wardPlus');
      break;
    }
    case 'duel': {
      damageFoe(v + light + foresightBonus, lane, `${card.name} duels for ${v + light + foresightBonus}.`);
      G.fStatus.weak = (G.fStatus.weak || 0) + 1 + Math.floor(card.tier / 3) + relicFx('duelWeak') + relicFx('weakPlus');
      break;
    }
    case 'sage': {
      drawCards(1 + Math.floor(card.tier / 2));
      if (card.tier >= 4) G.energy += 1;
      if (relicFx('sageBlock')) G.block += relicFx('sageBlock');
      break;
    }
    case 'pyre': {
      for (let l = 0; l < 3; l++) {
        if (G.intents[l]) damageFoe(v + relicFx('pyreBonus') + (l === lane ? light + foresightBonus : 0), l, null);
        if (G.screen !== 'battle') break;
      }
      logLine(`${card.name} burns every lane.`);
      break;
    }
    case 'colossus': {
      damageFoe(v + light + foresightBonus, lane, `${card.name} falls for ${v + light + foresightBonus}.`);
      if (card.tier >= 5) gainBlock(8, lane, preLight);
      break;
    }
    case 'echo': {
      const dmg = v + light * 2 + foresightBonus;
      damageFoe(dmg, lane, `${card.name} echoes for ${dmg} (value ${v} + twice light ${light}).`);
      break;
    }
    case 'leech': {
      const dmg = v + light + foresightBonus;
      damageFoe(dmg, lane, `${card.name} drains for ${dmg}.`);
      const heal = Math.ceil(dmg / 2);
      G.playerHp = Math.min(G.playerMaxHp, G.playerHp + heal);
      floater(180, 462, `+${heal} life`, '#8affa8');
      break;
    }
    case 'rally': gainBlock(v, lane, preLight); drawCards(1); break;
    case 'shatter': {
      const dmg = (preLight === 0 ? v * 2 : v + light) + foresightBonus;
      damageFoe(dmg, lane, preLight === 0 ? `${card.name} SHATTERS the dark for ${dmg}.` : `${card.name} cracks for ${dmg}.`);
      break;
    }
    case 'kindle': {
      G.energy += 1;
      G.playerHp = Math.min(G.playerMaxHp, G.playerHp + v);
      floater(180, 462, `+1 ember, +${v} life`, '#ffc46b');
      break;
    }
    case 'thornwall': {
      gainBlock(v, lane, preLight);
      const amt = 2 + card.tier;
      G.fStatus.poison = (G.fStatus.poison || 0) + amt;
      floater(430, 60, `poison +${amt}`, '#5fd35f');
      break;
    }
    case 'gust': {
      for (let l = 0; l < 3; l++) {
        if (G.intents[l]) damageFoe(v + (l === lane ? light + foresightBonus : 0), l, null);
        if (G.screen !== 'battle') break;
      }
      logLine(`${card.name} gusts through every lane.`);
      drawCards(1);
      break;
    }
    case 'mirrorcard': {
      damageFoe(v + light + foresightBonus, lane, `${card.name} reflects for ${v + light + foresightBonus}.`);
      if (light > 0) gainBlock(light * 2, lane, preLight);
      break;
    }
    case 'oathcard': {
      gainBlock(v, lane, preLight);
      if (G.oath && !G.oathDone) {
        // Advance the oath directly, whatever its kind.
        G.snuffed += G.oath.kind === 'snuff' ? 1 : 0;
        G.blazingPlays += G.oath.kind === 'blazing' ? 1 : 0;
        G.darkStrikes += G.oath.kind === 'dark' ? 1 : 0;
        G.echoesClaimed += G.oath.kind === 'echoes' ? 1 : 0;
        G.cardsThisDuel += G.oath.kind === 'played' ? 1 : 0;
      }
      break;
    }
    case 'bearer': {
      damageFoe(v + foresightBonus, lane, `${card.name} bears the light for ${v + foresightBonus}.`);
      for (let l = 0; l < 3; l++) G.light[l] = clamp(G.light[l] + 1, 0, 3);
      logLine('Every lantern brightens +1.');
      break;
    }
    case 'seer': {
      G.foresight += 2 + card.tier;
      floater(laneX(lane), 210, `FORESIGHT +${2 + card.tier}`, '#a8e2ff');
      logLine(`${card.name} forecasts: next strike +${2 + card.tier}.`);
      gainBlock(light * 2, lane, preLight);
      drawCards(1 + Math.floor(card.tier / 2));
      break;
    }
    case 'chain': {
      const dmg = v + light + chainBonus + foresightBonus;
      damageFoe(dmg, lane, chainBonus
        ? `${card.name} CHAINS x${chainBonus / 3} for ${dmg} (value ${v} + light ${light} + chain ${chainBonus}).`
        : `${card.name} strikes for ${dmg}. Play another ${card.suit.name} card to build CHAIN.`);
      break;
    }
    case 'curse': {
      const loss = 2 + Math.floor(card.tier / 2);
      G.playerHp = Math.max(1, G.playerHp - loss);
      floater(180, 462, `-${loss} life (curse)`, '#c99aff');
      damageFoe(v + light + foresightBonus, lane, `${card.name} curses for ${v + light + foresightBonus}, costing ${loss} life.`);
      break;
    }
    case 'blessing': {
      const heal = Math.min(v, G.playerMaxHp - G.playerHp);
      G.playerHp += heal;
      floater(180, 462, `+${heal} life`, '#8affa8');
      gainBlock(Math.ceil(v / 2), lane, preLight);
      G.pStatus.ward = (G.pStatus.ward || 0) + 1;
      logLine(`${card.name} blesses: heal ${heal}, ward +1.`);
      break;
    }
    case 'sacrifice': {
      const loss = 3 + Math.floor(card.tier / 2);
      G.playerHp = Math.max(1, G.playerHp - loss);
      G.energy += 1;
      floater(180, 462, `-${loss} life, +1 ember`, '#ff8a6b');
      damageFoe(v + light + foresightBonus, lane, `${card.name}: sacrifice ${loss} life, strike ${v + light + foresightBonus}.`);
      break;
    }
    case 'alchemist': {
      const spent = Math.floor(G.block / 2); G.block -= spent;
      damageFoe(v + spent + light + foresightBonus, lane,
        `${card.name} transmutes ${spent} block into ${v + spent + light + foresightBonus} damage.`);
      break;
    }
    case 'timekeeper': {
      gainBlock(v, lane, preLight);
      G.nextEnergy += 1;
      logLine(`${card.name}: +1 ember next turn.`);
      drawCards(1);
      break;
    }
    case 'pilgrim': {
      damageFoe(v + light + foresightBonus, lane, `${card.name} strikes for ${v + light + foresightBonus}.`);
      for (let l = 0; l < 3; l++) G.light[l] = light;
      logLine(`Every lantern now burns at light ${light}.`);
      break;
    }
    case 'storm': {
      for (let l = 0; l < 3; l++) {
        if (G.intents[l]) damageFoe(v + chainBonus + (l === lane ? foresightBonus : 0), l, null);
        if (G.screen !== 'battle') break;
      }
      logLine(chainBonus ? `${card.name} storms every lane with CHAIN +${chainBonus}.` : `${card.name} storms every lane.`);
      break;
    }
    case 'grave': {
      damageFoe(v + light + foresightBonus, lane, `${card.name} strikes for ${v + light + foresightBonus}.`);
      const heal = Math.min(8, G.exhausted.length * 2, G.playerMaxHp - G.playerHp);
      if (heal > 0) { G.playerHp += heal; floater(180, 462, `+${heal} life`, '#8affa8'); }
      break;
    }
  }
  updateOath();
  if (card.exhaust) { G.exhausted.push(card.id); if (relicFx('exhaustDraw')) drawCards(1); }
  else G.discard.push(card.id);
  if (!G.hand.length && relicFx('emptyDraw')) drawCards(1);
  checkEnd();
  return true;
}
function endTurn() {
  if (G.screen !== 'battle') return;
  // Foe statuses tick first: burn and poison work while you watch.
  if (G.fStatus.burn > 0) {
    const d = G.fStatus.burn + relicFx('burnPlus');
    G.foeHp -= d; floater(330, 60, `burn -${d}`, '#ff7a3c');
    G.fStatus.burn = Math.max(0, G.fStatus.burn - 1);
    logLine(`Burn deals ${d} to ${G.foe.name}.`);
  }
  if (G.fStatus.poison > 0) {
    const d = G.fStatus.poison + relicFx('poisonPlus');
    G.foeHp -= d; floater(390, 60, `poison -${d}`, '#5fd35f');
    G.fStatus.poison = Math.max(0, G.fStatus.poison - 1);
    logLine(`Poison deals ${d} (ignores block).`);
  }
  if (checkEnd()) return;
  // Intent spirits strike. Dark lanes make them braver.
  for (let l = 0; l < 3; l++) {
    const s = G.intents[l];
    if (!s) continue;
    let atk = s.atk
      + (G.light[l] === 0 && !relicFx('nightLens') ? 2 : 0)
      - (G.fStatus.frost > 0 ? 2 : 0)
      - (G.fStatus.weak > 0 ? 2 : 0);
    atk = Math.max(0, atk);
    if (atk === 0) { logLine(`${s.name} is too frosted/weak to strike.`); continue; }
    if (G.pStatus.ward > 0) {
      G.pStatus.ward--; logLine(`Ward negates ${s.name}'s ${atk} damage.`);
      floater(300, 462, 'WARD', '#e0b36a'); continue;
    }
    atk = Math.max(0, atk - relicFx('armor'));
    const blocked = Math.min(G.block, atk);
    G.block -= blocked;
    const through = atk - blocked;
    G.playerHp -= through;
    floater(180, 462, through ? `-${through}` : 'blocked', through ? '#ff8a6b' : '#9fd0ff');
    logLine(`${s.name} hits for ${atk}${blocked ? ` (${blocked} blocked)` : ''}${G.light[l] === 0 ? ' from the dark (+2)' : ''}.`);
    if (through) { sfx.hurt(); G.shake = Math.max(G.shake, 6); }
    if (G.playerHp <= 0) {
      if (relicFx('lastMatch') && !G.lastMatchUsed) {
        G.lastMatchUsed = true; G.playerHp = 1;
        logLine('Last Match flares: you survive at 1 life.');
      } else { checkEnd(true); return; }
    }
  }
  if (G.fStatus.frost > 0) G.fStatus.frost--;
  if (G.fStatus.weak > 0) G.fStatus.weak--;
  if (G.fStatus.vuln > 0) G.fStatus.vuln--;
  // The duelist plays from their hand: refill empty lanes, then draw.
  for (let l = 0; l < 3; l++) {
    if (!G.intents[l] && G.foeHand > 0) {
      G.foeHand--; G.intents[l] = makeIntent(G.foe, l);
      logLine(`${G.foe.name} plays a card into ${LANES[l]}.`);
    }
  }
  G.foeHand = Math.min(7, G.foeHand + 2);
  if (G.mode === 'puzzle') { // one turn only
    G.screen = 'defeat'; sfx.lose();
    say('The puzzle lantern goes out. Press R to retry it.');
    return;
  }
  beginTurn(false);
  say(`Turn ${G.turn}. Light ${G.light.join('/')} — strike from the light.`);
}
function checkEnd(forceLose = false) {
  if (G.screen !== 'battle') return true;
  if (G.foeHp <= 0) {
    G.foeHp = 0; G.stats.duelsWon++; G.streak++;
    if (G.mode === 'campaign') G.campaignDone = Math.max(G.campaignDone, G.node + 1); // node cleared
    if (G.mode === 'puzzle') G.puzzlesDone = Math.max(G.puzzlesDone, G.puzzleIdx + 1);
    if (G.oath && G.oath.kind === 'swift' && G.turn <= G.oath.target) G.oathDone = true;
    const oathHeal = G.oathDone ? 10 : 0;
    if (G.oathDone) { G.oathsKept++; logLine(`Oath reward: +10 life (${G.oath.name} kept).`); }
    const heal = oathHeal + relicFx('winHeal') + (relicFx('duskHeal') ? G.light.filter(v => v > 0).length * 2 : 0);
    if (heal) G.playerHp = Math.min(G.playerMaxHp, G.playerHp + heal);
    const goldWon = 25 + G.act * 5 + (G.elite ? 30 : 0) + (G.nodeType === 'boss' ? 50 : 0);
    G.gold += goldWon;
    logLine(`Victory spoils: +${goldWon} gold (now ${G.gold}).`);
    // Rewards: draft 1 of 3 (or 4) cards — the last is an upgraded (+) card —
    // plus a relic every other duel, and always after elites/bosses.
    const tierCap = clamp(2 + Math.floor(G.stats.duelsWon / 2), 2, 6);
    const n = 3 + relicFx('draftPlus');
    G.rewardCards = [];
    while (G.rewardCards.length < n - 1) {
      const id = randomCardId(1, tierCap);
      if (!G.rewardCards.includes(id)) G.rewardCards.push(id);
    }
    G.rewardCards.push(randomCardId(1, tierCap) + UPG);
    const unowned = RELICS.filter(r => !G.relics.includes(r.id));
    G.rewardRelic = ((G.stats.duelsWon % 2 === 1 || G.elite || G.nodeType === 'boss') && unowned.length) ? pick(unowned) : null;
    G.screen = 'victory'; sfx.win();
    say(`Victory over ${G.foe.name}. Draft a card, then take the next duel.`);
    return true;
  }
  if (forceLose || G.playerHp <= 0) {
    G.playerHp = Math.max(0, G.playerHp);
    G.screen = 'defeat'; sfx.lose();
    say(`Defeat. ${G.foe.name} snuffs your lantern on turn ${G.turn}.`);
    return true;
  }
  return false;
}
function claimReward(cardId) {
  if (cardId != null) { G.deck.push(cardId); if (isUpgraded(cardId)) G.upgradesDone++; logLine(`Drafted ${cardById(cardId).name} into your deck (${G.deck.length} cards).`); }
  if (G.rewardRelic) {
    G.relics.push(G.rewardRelic.id);
    if (G.rewardRelic.fx.maxHp) {
      G.playerMaxHp += G.rewardRelic.fx.maxHp;
      G.playerHp = Math.min(G.playerMaxHp, G.playerHp + G.rewardRelic.fx.maxHp);
    }
    logLine(`Relic gained: ${G.rewardRelic.name}.`);
    G.rewardRelic = null;
  }
  G.rewardCards = [];
}
function nextDuel() {
  if (G.mode === 'campaign') {
    advanceNode();
  } else if (G.mode === 'endless' || G.mode === 'daily') {
    const idx = ri(0, DUELISTS.length - 1);
    startDuel(idx, { scale: 1 + G.streak * 0.18 });
    G.playerHp = Math.min(G.playerMaxHp, G.playerHp + 10);
  } else if (G.mode === 'gauntlet') {
    startDuel(ri(0, 23), { scale: 1 + G.streak * 0.12 });
    G.playerHp = Math.min(G.playerMaxHp, G.playerHp + 8);
  } else if (G.mode === 'puzzle') {
    G.puzzleIdx = Math.min(PUZZLES.length - 1, G.puzzleIdx + 1);
    startPuzzle(G.puzzleIdx);
  }
}
function startPuzzle(i) {
  G.mode = 'puzzle'; G.puzzleIdx = i;
  const p = PUZZLES[i];
  if (!G.deck.length) { newRun('puzzle', 777 + i); G.mode = 'puzzle'; G.puzzleIdx = i; }
  G.playerHp = G.playerMaxHp;
  startDuel(i % DUELISTS.length, { foeHp: p.foeHp, light: p.light });
  say(`${p.name}: ${p.hint}`);
}
function startGauntletDraft() {
  newRun('gauntlet', (Date.now() % 100000) | 0);
  G.deck = []; G.draftPicks = 0;
  G.draftPool = [randomCardId(1, 3), randomCardId(1, 4), randomCardId(2, 4)];
  G.screen = 'draft';
  say('Draft Gauntlet: pick 12 cards, one of three at a time.');
}

// ---------- drawing helpers ----------
let hitboxes = [];
function hit(x, y, w, h, fn, label) { hitboxes.push({ x, y, w, h, fn, label }); }
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function txt(s, x, y, size = 16, color = '#f2ead8', align = 'left', weight = 600) {
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.font = `${weight} ${size}px Georgia, 'Times New Roman', serif`;
  ctx.fillText(s, x, y);
}
function wrap(s, x, y, maxW, size, color, lineH, align = 'left', weight = 500) {
  ctx.font = `${weight} ${size}px Georgia, serif`;
  const words = s.split(' '); let line = '', yy = y;
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) {
      txt(line, x, yy, size, color, align, weight); yy += lineH; line = w;
    } else line = test;
  }
  if (line) txt(line, x, yy, size, color, align, weight);
  return yy;
}
function panel(x, y, w, h, fill = 'rgba(16,20,38,0.92)', stroke = '#4a5578') {
  rr(x, y, w, h, 14); ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke();
}
function button(x, y, w, h, label, fn, accent = '#ffb347', size = 17) {
  const hov = G.mouseX >= x && G.mouseX <= x + w && G.mouseY >= y && G.mouseY <= y + h;
  rr(x, y, w, h, 10);
  ctx.fillStyle = hov ? '#3a2c14' : '#241d10'; ctx.fill();
  ctx.strokeStyle = accent; ctx.lineWidth = hov ? 2.5 : 1.5; ctx.stroke();
  txt(label, x + w / 2, y + h / 2, size, hov ? '#ffe3ae' : '#f2d9a8', 'center', 700);
  hit(x, y, w, h, fn, label);
}
function suitIcon(suit, x, y, r) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = suit.color; ctx.strokeStyle = suit.color; ctx.lineWidth = 2;
  if (suit.id === 'ember') { // flame
    ctx.beginPath(); ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r * 0.9, -r * 0.1, r * 0.55, r * 0.6);
    ctx.quadraticCurveTo(r * 0.3, r, 0, r);
    ctx.quadraticCurveTo(-r * 0.3, r, -r * 0.55, r * 0.6);
    ctx.quadraticCurveTo(-r * 0.9, -r * 0.1, 0, -r); ctx.fill();
    ctx.fillStyle = suit.glow; ctx.beginPath(); ctx.arc(0, r * 0.35, r * 0.32, 0, 7); ctx.fill();
  } else if (suit.id === 'tide') { // droplet
    ctx.beginPath(); ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r * 0.85, r * 0.25, r * 0.6, r * 0.65);
    ctx.quadraticCurveTo(r * 0.35, r, 0, r);
    ctx.quadraticCurveTo(-r * 0.35, r, -r * 0.6, r * 0.65);
    ctx.quadraticCurveTo(-r * 0.85, r * 0.25, 0, -r); ctx.fill();
  } else if (suit.id === 'thorn') { // leaf with thorn stem
    ctx.beginPath(); ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r, 0, 0, r * 0.8);
    ctx.quadraticCurveTo(-r, 0, 0, -r); ctx.fill();
    ctx.strokeStyle = suit.dark; ctx.beginPath(); ctx.moveTo(0, -r * 0.8); ctx.lineTo(0, r); ctx.stroke();
  } else if (suit.id === 'gale') { // swirl arcs
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.arc(0, 0, r * (0.35 + i * 0.3), i * 1.1, i * 1.1 + 3.6); ctx.stroke();
    }
  } else if (suit.id === 'stone') { // hexagon gem
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 3 * i - Math.PI / 2;
      const px = Math.cos(a) * r, py = Math.sin(a) * r;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = suit.glow; ctx.beginPath(); ctx.arc(0, 0, r * 0.35, 0, 7); ctx.fill();
  } else { // moon crescent
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath(); ctx.arc(r * 0.45, -r * 0.25, r * 0.8, 0, 7); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.restore();
}
function lantern(x, y, r, light, color = '#ffb347') {
  // Paper lantern: ribs, caps, glow scaled by light level 0-3.
  if (light > 0) {
    const g = ctx.createRadialGradient(x, y, 2, x, y, r * (2.2 + light));
    g.addColorStop(0, `rgba(255,180,80,${0.22 + light * 0.13})`);
    g.addColorStop(1, 'rgba(255,180,80,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * (2.2 + light), 0, 7); ctx.fill();
  }
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = light === 0 ? '#2a2f45' : color;
  ctx.beginPath(); ctx.ellipse(0, 0, r * 0.78, r, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = light === 0 ? '#454d6e' : '#8a5a1e'; ctx.lineWidth = 1.4;
  for (const f of [-0.5, 0, 0.5]) {
    ctx.beginPath(); ctx.ellipse(0, 0, Math.abs(f) < 0.01 ? r * 0.2 : r * 0.78 * (1 - Math.abs(f) * 0.55), r, 0, 0, 7); ctx.stroke();
  }
  ctx.fillStyle = '#3a2c14';
  ctx.fillRect(-r * 0.34, -r - 5, r * 0.68, 6);
  ctx.fillRect(-r * 0.34, r - 1, r * 0.68, 6);
  ctx.strokeStyle = '#6b5322'; ctx.beginPath(); ctx.moveTo(0, -r - 5); ctx.lineTo(0, -r - 16); ctx.stroke();
  if (light > 0) { ctx.fillStyle = '#fff3d0'; ctx.beginPath(); ctx.arc(0, 0, r * 0.3, 0, 7); ctx.fill(); }
  ctx.restore();
}
function spiritPortrait(suit, x, y, r, seedN = 0) {
  // Abstract lantern-spirit: hooded glow orb, closed-arc eyes, no mouth/teeth.
  const g = ctx.createRadialGradient(x, y, 2, x, y, r * 1.9);
  g.addColorStop(0, suit.color + '55'); g.addColorStop(1, suit.color + '00');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 1.9, 0, 7); ctx.fill();
  ctx.fillStyle = suit.dark;
  ctx.beginPath();
  ctx.moveTo(x - r, y + r * 1.05);
  ctx.quadraticCurveTo(x - r * 1.05, y - r * 0.7, x, y - r * 1.15);
  ctx.quadraticCurveTo(x + r * 1.05, y - r * 0.7, x + r, y + r * 1.05);
  ctx.quadraticCurveTo(x + r * 0.5, y + r * 0.8, x, y + r * 1.05);
  ctx.quadraticCurveTo(x - r * 0.5, y + r * 0.8, x - r, y + r * 1.05);
  ctx.fill();
  ctx.strokeStyle = suit.color; ctx.lineWidth = 2; ctx.stroke();
  const fg = ctx.createRadialGradient(x, y - r * 0.15, 1, x, y, r * 0.72);
  fg.addColorStop(0, '#fff6dd'); fg.addColorStop(1, suit.glow);
  ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(x, y - r * 0.12, r * 0.62, 0, 7); ctx.fill();
  ctx.strokeStyle = '#3a2c14'; ctx.lineWidth = Math.max(1.6, r * 0.07); ctx.lineCap = 'round';
  for (const s of [-1, 1]) { // serene closed eyes (arcs)
    ctx.beginPath(); ctx.arc(x + s * r * 0.26, y - r * 0.18, r * 0.13, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
  }
  // tiny lantern held below the chin
  lantern(x, y + r * 0.78, r * 0.3, 2, suit.color);
  if (seedN % 3 === 0) { // horn / crest variant
    ctx.strokeStyle = suit.color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x - r * 0.4, y - r * 0.95); ctx.quadraticCurveTo(x - r * 0.75, y - r * 1.45, x - r * 0.35, y - r * 1.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + r * 0.4, y - r * 0.95); ctx.quadraticCurveTo(x + r * 0.75, y - r * 1.45, x + r * 0.35, y - r * 1.5); ctx.stroke();
  }
}
function lifeBar(x, y, w, hp, maxHp, color) {
  rr(x, y, w, 20, 9); ctx.fillStyle = '#141830'; ctx.fill();
  ctx.strokeStyle = '#4a5578'; ctx.lineWidth = 1.2; ctx.stroke();
  const f = clamp(hp / Math.max(1, maxHp), 0, 1);
  if (f > 0) { rr(x + 2, y + 2, (w - 4) * f, 16, 7); ctx.fillStyle = color; ctx.fill(); }
  txt(`${hp} / ${maxHp} LIFE`, x + w / 2, y + 10, 14, '#ffffff', 'center', 800);
}
function statusChips(status, x, y) {
  const defs = [['burn', '#ff7a3c'], ['poison', '#5fd35f'], ['frost', '#a8e2ff'],
    ['weak', '#c9d6ff'], ['vuln', '#ff6b9d'], ['ward', '#e0b36a']];
  let cx = x;
  for (const [k, c] of defs) {
    const v = status[k] || 0;
    if (!v) continue;
    const label = `${k.toUpperCase()} ${v}`;
    ctx.font = '700 12px Georgia, serif';
    const w = ctx.measureText(label).width + 16;
    rr(cx, y - 11, w, 22, 11); ctx.fillStyle = '#141830'; ctx.fill();
    ctx.strokeStyle = c; ctx.lineWidth = 1.3; ctx.stroke();
    txt(label, cx + w / 2, y, 12, c, 'center', 700);
    cx += w + 6;
  }
  return cx;
}
function drawCardFace(card, x, y, w, h, opts = {}) {
  const suit = card.suit;
  ctx.save();
  if (opts.angle) { ctx.translate(x + w / 2, y + h); ctx.rotate(opts.angle); ctx.translate(-w / 2, -h); x = 0; y = 0; }
  // shadow + body
  rr(x + 3, y + 5, w, h, 12); ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fill();
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, '#232946'); grad.addColorStop(0.55, '#171c33'); grad.addColorStop(1, suit.dark);
  rr(x, y, w, h, 12); ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = opts.selected ? '#ffd76b' : card.upgraded ? '#ffd76b' : suit.color;
  ctx.lineWidth = opts.selected ? 3.5 : 2; ctx.stroke();
  rr(x + 5, y + 5, w - 10, h - 10, 9);
  ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = 1; ctx.stroke();
  // cost orb (top-left, big and readable)
  const cr = w * 0.115;
  ctx.beginPath(); ctx.arc(x + cr + 7, y + cr + 7, cr, 0, 7);
  ctx.fillStyle = opts.affordable === false ? '#5a3a3a' : '#ff9a3c'; ctx.fill();
  ctx.strokeStyle = '#ffe3ae'; ctx.lineWidth = 2; ctx.stroke();
  txt(String(cardCost(card)), x + cr + 7, y + cr + 8, cr * 1.25, '#2a1602', 'center', 900);
  txt('EMBER', x + cr + 7, y + cr * 2 + 15, 8.5, '#ffc46b', 'center', 700);
  // suit icon + suit name top-right
  suitIcon(suit, x + w - cr - 8, y + cr + 7, cr * 0.92);
  txt(suit.name.toUpperCase(), x + w - cr - 8, y + cr * 2 + 15, 9, suit.color, 'center', 800);
  // name (wrapped, centered between cost and suit; capped at two lines so
  // three-word names like "Eclipse Pyre Herald" shrink instead of wrapping
  // onto the epithet/tier line below)
  const nameMaxW = w - cr * 2 - 56;
  let nameSize = w > 150 ? 14.5 : 13, nameLines = [card.name];
  for (; nameSize >= 9.5; nameSize -= 0.5) {
    ctx.font = `800 ${nameSize}px Georgia, 'Times New Roman', serif`;
    nameLines = []; let line = '';
    for (const word of card.name.split(' ')) {
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width > nameMaxW && line) { nameLines.push(line); line = word; }
      else line = test;
    }
    if (line) nameLines.push(line);
    if (nameLines.length <= 2) break;
  }
  nameLines.slice(0, 2).forEach((line, i) =>
    txt(line, x + w / 2, y + 24 + i * (nameSize + 3), nameSize, '#fff6dd', 'center', 800));
  txt(`${card.epithet} · Tier ${card.tier}`, x + w / 2, y + 56, 10.5, '#b9c2e0', 'center', 600);
  // art window: lantern spirit of the suit
  const ay = y + 64, ah = h * 0.30;
  rr(x + 10, ay, w - 20, ah, 8);
  const ag = ctx.createRadialGradient(x + w / 2, ay + ah / 2, 4, x + w / 2, ay + ah / 2, w * 0.62);
  ag.addColorStop(0, suit.dark); ag.addColorStop(1, '#0d1122');
  ctx.fillStyle = ag; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.stroke();
  spiritPortrait(suit, x + w / 2, ay + ah / 2, Math.min(w, ah) * 0.34, card.id);
  // big value + kind
  const vy = ay + ah + 22;
  txt(String(card.value), x + 30, vy, 36, '#ffd76b', 'center', 900);
  txt(card.kind === 'block' || card.kind === 'ward' || card.kind === 'timekeeper' ? 'BLOCK'
    : card.kind === 'mend' || card.kind === 'blessing' ? 'HEAL'
    : card.kind === 'hex' ? 'HEX' : card.kind === 'sage' || card.kind === 'seer' ? 'DRAW' : 'DAMAGE',
    x + 30, vy + 24, 9, '#b9c2e0', 'center', 800);
  txt(card.role.noun.toUpperCase(), x + w - 14, vy - 8, 11, suit.color, 'right', 800);
  txt(card.upgraded ? 'UPGRADED +' : card.exhaust ? 'EXHAUST' : 'LANTERN CARD',
    x + w - 14, vy + 10, 9.5, card.upgraded ? '#ffd76b' : '#8d97bb', 'right', 700);
  // rules text
  wrap(card.text, x + 12, vy + 38, w - 24, 11, '#e8e2d0', 13.5, 'left', 500);
  // tier pips along the bottom
  for (let i = 0; i < 6; i++) {
    ctx.beginPath(); ctx.arc(x + w / 2 - 37.5 + i * 15, y + h - 13, 4.2, 0, 7);
    ctx.fillStyle = i < card.tier ? suit.color : 'rgba(255,255,255,0.18)'; ctx.fill();
  }
  if (opts.keyLabel) {
    rr(x + w / 2 - 13, y - 13, 26, 26, 7);
    ctx.fillStyle = opts.selected ? '#ffd76b' : '#232946'; ctx.fill();
    ctx.strokeStyle = '#8d97bb'; ctx.lineWidth = 1.2; ctx.stroke();
    txt(opts.keyLabel, x + w / 2, y, 15, opts.selected ? '#2a1602' : '#f2ead8', 'center', 900);
  }
  ctx.restore();
}
function drawCardBack(x, y, w, h, suitColor = '#ffb347', angle = 0) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2); ctx.rotate(angle); ctx.translate(-w / 2, -h / 2);
  rr(2, 4, w, h, 10); ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fill();
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#2b2140'); grad.addColorStop(1, '#141830');
  rr(0, 0, w, h, 10); ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = suitColor; ctx.lineWidth = 2; ctx.stroke();
  rr(6, 6, w - 12, h - 12, 8); ctx.strokeStyle = 'rgba(255,211,107,0.5)'; ctx.lineWidth = 1.2; ctx.stroke();
  lantern(w / 2, h / 2, Math.min(w, h) * 0.3, 3, suitColor);
  ctx.restore();
}
function laneX(lane) { return [225, 640, 1055][lane]; }
function drawBackground() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0b0e1f'); g.addColorStop(0.55, '#121733'); g.addColorStop(1, '#1a1430');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // stars + distant lanterns (deterministic)
  const sr = mulberry(42);
  for (let i = 0; i < 130; i++) {
    ctx.fillStyle = `rgba(255,244,214,${0.25 + sr() * 0.6})`;
    ctx.beginPath(); ctx.arc(sr() * W, sr() * 430, sr() * 1.6 + 0.4, 0, 7); ctx.fill();
  }
  for (let i = 0; i < 14; i++) {
    lantern(40 + sr() * (W - 80), 30 + sr() * 300, 7 + sr() * 9, 2, pick2(sr));
  }
  // table felt
  const tg = ctx.createRadialGradient(640, 430, 80, 640, 430, 760);
  tg.addColorStop(0, 'rgba(58,44,92,0.55)'); tg.addColorStop(1, 'rgba(10,12,28,0)');
  ctx.fillStyle = tg; ctx.fillRect(0, 90, W, H - 90);
}
function pick2(sr) { return ['#ffb347', '#ff7a3c', '#c99aff', '#3cb6ff'][Math.floor(sr() * 4)]; }

// ---------- battle screen ----------
function drawBattle() {
  const foe = G.foe || DUELISTS[0];
  // --- foe strip ---
  panel(16, 12, 1248, 92);
  spiritPortrait(foe.suit, 66, 56, 34, foe.idx);
  txt((G.foeLabel || foe.name) + (foe.boss ? '  ★ BOSS' : ''), 116, 34, 19, '#fff6dd', 'left', 800);
  suitIcon(foe.suit, 122, 62, 10);
  txt(`${foe.suit.name} duelist`, 140, 62, 13, foe.suit.color, 'left', 700);
  lifeBar(116, 74, 300, G.foeHp, G.foeMaxHp, '#e05252');
  statusChips(G.fStatus, 430, 36);
  if (G.oath) {
    const o = G.oath;
    const prog = o.kind === 'swift' ? `turn ${G.turn}/${o.target}` : `${Math.min(G.oathProgress, o.target)}/${o.target}`;
    txt(G.oathDone ? `★ OATH KEPT — heal 10 on victory` : `OATH: ${o.text} (${prog})`,
      430, 82, 12, G.oathDone ? '#8affa8' : '#ffd76b', 'left', 800);
  }
  // opponent hand: backs + count (revealed count with Archive Key)
  txt("OPPONENT'S HAND", 742, 28, 12, '#b9c2e0', 'center', 800);
  const bw = 52, bh = 72, n = G.foeHand;
  const totalW = n ? bw + (n - 1) * 30 : 0;
  for (let i = 0; i < n; i++) {
    drawCardBack(742 - totalW / 2 + i * 30, 38, bw, bh, foe.suit.color, (i - (n - 1) / 2) * 0.045);
  }
  rr(742 - 62, 84, 124, 22, 11); ctx.fillStyle = '#0d1122'; ctx.fill();
  ctx.strokeStyle = foe.suit.color; ctx.stroke();
  txt(`${n} cards in hand`, 742, 95, 13, '#fff6dd', 'center', 800);
  // right: mode / turn / piles
  txt(`${G.mode.toUpperCase()}${G.mode === 'campaign' ? ` · ACT ${['I', 'II', 'III'][G.act - 1]} · NODE ${G.node + 1}/24 · ASC ${G.ascension}` : G.mode === 'puzzle' ? ` ${G.puzzleIdx + 1}/12` : ` · STREAK ${G.streak}`}`,
    1240, 30, 14, '#ffd76b', 'right', 800);
  txt(`Turn ${G.turn}`, 1240, 54, 20, '#fff6dd', 'right', 800);
  txt(`Deck ${G.drawPile.length} · Discard ${G.discard.length} · Exhaust ${G.exhausted.length} · ${G.gold} gold`,
    1240, 80, 13, '#b9c2e0', 'right', 600);

  // --- three lantern lanes ---
  for (let lane = 0; lane < 3; lane++) {
    const cx = laneX(lane), x = cx - 195, y = 116, w = 390, h = 292;
    const light = G.light[lane];
    const flash = G.flashLane === lane && G.flashT > 0;
    // lane glow by light level
    if (light > 0) {
      const g = ctx.createRadialGradient(cx, y + 130, 10, cx, y + 130, 300);
      g.addColorStop(0, `rgba(255,178,84,${0.10 + light * 0.07})`); g.addColorStop(1, 'rgba(255,178,84,0)');
      ctx.fillStyle = g; ctx.fillRect(x - 20, y - 10, w + 40, h + 30);
    }
    panel(x, y, w, h, light === 0 ? 'rgba(10,12,26,0.94)' : 'rgba(24,22,44,0.92)',
      flash ? '#ffd76b' : G.sel >= 0 ? '#c9a24d' : '#4a5578');
    hit(x, y, w, h, () => { if (G.sel >= 0) playCard(G.sel, lane); else G.forecastLane = lane; }, `lane ${lane}`);
    lantern(cx - 150, y + 42, 21, light);
    txt(LANES[lane].toUpperCase(), cx - 118, y + 32, 17, light === 0 ? '#8d97bb' : '#ffe3ae', 'left', 800);
    txt(light === 0 ? 'DARK — foes +2 ATK, block halved'
      : light === 3 ? 'BLAZING — strikes +3' : `Light ${light} — strikes +${light}`,
      cx - 118, y + 54, 12.5, light === 0 ? '#ff9a8a' : '#b9c2e0', 'left', 600);
    // light pips 0-3
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.arc(cx + 88 + i * 28, y + 40, 11, 0, 7);
      ctx.fillStyle = i < light ? '#ffb347' : '#232946'; ctx.fill();
      ctx.strokeStyle = i < light ? '#ffe3ae' : '#4a5578'; ctx.lineWidth = 1.6; ctx.stroke();
      if (i < light) { ctx.fillStyle = '#fff3d0'; ctx.beginPath(); ctx.arc(cx + 88 + i * 28, y + 40, 4.5, 0, 7); ctx.fill(); }
    }
    txt(`LIGHT ${light}/3`, cx + 116, y + 62, 11, '#b9c2e0', 'center', 800);
    txt(['Q', 'W', 'E'][lane], x + w - 20, y + 26, 15, '#8d97bb', 'center', 900);
    // intent spirit card face-up in the lane
    const s = G.intents[lane];
    if (s) {
      const iw = 168, ih = 176, ix = cx - iw / 2, iy = y + 72;
      rr(ix + 3, iy + 5, iw, ih, 12); ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fill();
      const grad = ctx.createLinearGradient(ix, iy, ix, iy + ih);
      grad.addColorStop(0, '#33203a'); grad.addColorStop(1, s.suit.dark);
      rr(ix, iy, iw, ih, 12); ctx.fillStyle = grad; ctx.fill();
      ctx.strokeStyle = '#e05252'; ctx.lineWidth = 2.2; ctx.stroke();
      txt('INTENT — WILL STRIKE', cx, iy + 16, 10.5, '#ff9a8a', 'center', 800);
      spiritPortrait(s.suit, cx, iy + 58, 31, lane + s.name.length);
      txt(s.name, cx, iy + 100, 16, '#fff6dd', 'center', 800);
      suitIcon(s.suit, cx - 44, iy + 116, 9);
      txt(`${s.suit.name} spirit`, cx + 8, iy + 116, 12, s.suit.color, 'center', 700);
      // HP and ATK badges, big numerals
      const effAtk = Math.max(0, s.atk + (light === 0 && !relicFx('nightLens') ? 2 : 0)
        - (G.fStatus.frost > 0 ? 2 : 0) - (G.fStatus.weak > 0 ? 2 : 0));
      rr(ix + 10, iy + ih - 42, 68, 34, 9); ctx.fillStyle = '#5c1a1a'; ctx.fill();
      ctx.strokeStyle = '#ff8a6b'; ctx.stroke();
      txt(`${s.hp} HP`, ix + 44, iy + ih - 25, 17, '#ffd9d0', 'center', 900);
      rr(ix + iw - 78, iy + ih - 42, 68, 34, 9); ctx.fillStyle = '#4d3205'; ctx.fill();
      ctx.strokeStyle = '#ffb347'; ctx.stroke();
      txt(`${effAtk} ATK`, ix + iw - 44, iy + ih - 25, 17, '#ffe3ae', 'center', 900);
      // hp bar
      rr(ix + 10, iy + ih - 52, iw - 20, 6, 3); ctx.fillStyle = '#141830'; ctx.fill();
      rr(ix + 10, iy + ih - 52, (iw - 20) * clamp(s.hp / s.maxHp, 0, 1), 6, 3);
      ctx.fillStyle = '#e05252'; ctx.fill();
    } else {
      txt('— lane clear —', cx, y + 170, 17, '#6b7595', 'center', 700);
      txt('Strikes here hit the duelist directly.', cx, y + 196, 12.5, '#6b7595', 'center', 500);
      lantern(cx, y + 130, 16, light);
    }
    // FORECAST bar: exact outcome of the selected/hovered card in THIS lane.
    const fIdx = G.sel >= 0 ? G.sel : G.hover;
    const fc = (G.screen === 'battle' && fIdx >= 0) ? forecastFor(fIdx, lane) : null;
    if (fc) {
      const chosen = G.forecastLane === lane;
      rr(x + 8, y + h - 42, w - 16, 36, 9);
      ctx.fillStyle = chosen ? 'rgba(77,58,5,0.97)' : 'rgba(13,16,34,0.94)'; ctx.fill();
      ctx.strokeStyle = chosen ? '#ffd76b' : '#4a5578'; ctx.lineWidth = chosen ? 2.2 : 1.2; ctx.stroke();
      const main = fc.damage > 0
        ? `FORECAST ${['Q', 'W', 'E'][lane]}: ${fc.damage} DMG${fc.aoe ? ' to EVERY spirit' : fc.snuff ? ` → SNUFF +ECHO · overflow ${fc.overflow}` : fc.spiritHp != null ? ` → spirit ${fc.spiritHp}→${fc.spiritHpAfter} HP` : ` → duelist ${G.foeHp}→${fc.foeHpAfter}`}`
        : `FORECAST ${['Q', 'W', 'E'][lane]}: ${fc.block ? `+${fc.block} BLOCK` : ''}${fc.heal ? ` heal +${fc.heal}` : ''}${fc.draw ? ` draw ${fc.draw}` : ''}${fc.notes.length ? ' · ' + fc.notes[0] : ''}`;
      txt(main, cx, y + h - 31, 13.5, chosen ? '#ffe3ae' : '#d8def2', 'center', 800);
      txt(`light ${fc.lightBefore.join('/')} → ${fc.lightAfter.join('/')} · ember ${G.energy}→${fc.energyAfter}${fc.block && fc.damage ? ` · block +${fc.block}` : ''}${fc.heal && fc.damage ? ` · heal +${fc.heal}` : ''}${fc.draw && fc.damage ? ` · draw ${fc.draw}` : ''}${fc.notes.length && fc.damage ? ' · ' + fc.notes.join(' · ') : ''}`,
        cx, y + h - 15, 11.5, '#b9c2e0', 'center', 600);
    } else {
      const played = G.lanesPlayed[lane];
      if (played.length) {
        txt(`Your cards here: ${played.length}`, x + 16, y + h - 16, 12, '#b9c2e0', 'left', 600);
        played.slice(-5).forEach((id, i) => {
          drawCardBack(x + w - 34 - i * 20, y + h - 40, 28, 38, cardById(id).suit.color, 0);
        });
      } else {
        txt('Select a card — FORECAST shows exact damage / block / light here', cx, y + h - 20, 11.5, '#6b7595', 'center', 600);
      }
    }
  }

  // --- player strip ---
  panel(16, 418, 1248, 84);
  spiritPortrait(SUITS[0], 62, 458, 30, 1);
  txt('You — Lantern Keeper', 108, 438, 17, '#fff6dd', 'left', 800);
  lifeBar(108, 454, 270, G.playerHp, G.playerMaxHp, '#4db36b');
  statusChips(G.pStatus, 108, 490);
  // block shield
  ctx.save(); ctx.translate(428, 452);
  ctx.fillStyle = G.block > 0 ? '#3c6ea8' : '#232946';
  ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(20, -16); ctx.lineTo(20, 6);
  ctx.quadraticCurveTo(20, 22, 0, 28); ctx.quadraticCurveTo(-20, 22, -20, 6);
  ctx.lineTo(-20, -16); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#9fd0ff'; ctx.lineWidth = 2; ctx.stroke();
  txt(String(G.block), 0, 2, 20, '#ffffff', 'center', 900);
  ctx.restore();
  txt('BLOCK', 428, 490, 11, '#9fd0ff', 'center', 800);
  // energy (ember) orbs
  txt('EMBER (ENERGY)', 540, 434, 11, '#ffc46b', 'left', 800);
  for (let i = 0; i < Math.max(G.maxEnergy, G.energy); i++) {
    const ex = 556 + i * 38;
    ctx.beginPath(); ctx.arc(ex, 462, 15, 0, 7);
    ctx.fillStyle = i < G.energy ? '#ff9a3c' : '#232946'; ctx.fill();
    ctx.strokeStyle = i < G.energy ? '#ffe3ae' : '#4a5578'; ctx.lineWidth = 2; ctx.stroke();
    if (i < G.energy) { ctx.fillStyle = '#fff3d0'; ctx.beginPath(); ctx.arc(ex, 462, 6, 0, 7); ctx.fill(); }
  }
  txt(`${G.energy} / ${G.maxEnergy}`, 556 + Math.max(G.maxEnergy, G.energy) * 38 + 6, 462, 16, '#ffe3ae', 'left', 800);
  // relics owned
  txt(`RELICS ${G.relics.length}/48`, 760, 434, 11, '#c99aff', 'left', 800);
  G.relics.slice(0, 8).forEach((id, i) => {
    const rx = 776 + i * 34;
    ctx.beginPath(); ctx.arc(rx, 462, 14, 0, 7);
    ctx.fillStyle = '#2b2140'; ctx.fill(); ctx.strokeStyle = '#c99aff'; ctx.lineWidth = 1.6; ctx.stroke();
    lantern(rx, 462, 8, 2, '#c99aff');
  });
  if (!G.relics.length) txt('none yet — win duels to earn them', 760, 462, 12.5, '#8d97bb', 'left', 500);
  txt(`CHAIN ${G.chainSuit ? suitById(G.chainSuit).name + ' x' + G.chainCount : '—'} · FORESIGHT +${G.foresight}${G.nextEnergy ? ` · +${G.nextEnergy} ember next turn` : ''}`,
    540, 490, 12, '#a8e2ff', 'left', 800);
  // log (last line)
  txt((G.log[0] || '').slice(0, 54), 752, 490, 11.5, '#b9c2e0', 'left', 500);
  button(1086, 432, 162, 56, 'END TURN  ⏎', () => endTurn(), '#ffb347', 18);
  txt('Space', 1167, 496, 11, '#8d97bb', 'center', 600);

  // --- player hand, fanned and readable ---
  const hand = G.hand, cw = 172, ch = 234;
  const spacing = hand.length <= 1 ? 0 : Math.min(178, (W - 220) / Math.max(1, hand.length - 1));
  const startX = 640 - (spacing * (hand.length - 1)) / 2 - cw / 2;
  txt('YOUR HAND — 1–7 select · Q/W/E play · ←/→ forecast lane', 640, 516, 12.5, '#8d97bb', 'center', 700);
  button(16, 502, 118, 28, 'CODEX (K)', () => { G.prevScreen = G.screen; G.screen = 'codex'; }, '#8d97bb', 12);
  button(1146, 502, 118, 28, 'DECK (V)', () => { G.prevScreen = G.screen; G.screen = 'deck'; }, '#8d97bb', 12);
  hand.forEach((id, i) => {
    const card = cardById(id);
    const sel = G.sel === i, hov = G.hover === i;
    const x = startX + i * spacing;
    const y = 528 - (sel ? 28 : hov ? 12 : 0) + Math.abs(i - (hand.length - 1) / 2) * 5;
    const angle = (i - (hand.length - 1) / 2) * 0.028;
    drawCardFace(card, x, y, cw, ch, {
      selected: sel, angle, keyLabel: String(i + 1),
      affordable: cardCost(card) <= G.energy,
    });
    hit(x, y, cw, ch, () => {
      if (G.sel === i) { /* second click: play into brightest lane */ playCard(i, G.light.indexOf(Math.max(...G.light))); }
      else { G.sel = i; sfx.select(); say(`${card.name}: ${card.text} Press Q, W or E for a lane.`); }
    }, `hand ${i}`);
  });
  if (!hand.length) txt('Hand empty — end the turn to draw again.', 640, 640, 18, '#8d97bb', 'center', 600);
  const sIdx = G.sel >= 0 ? G.sel : G.hover;
  if (G.screen === 'battle' && sIdx >= 0 && hand[sIdx] != null) {
    const fc = forecastFor(sIdx, G.forecastLane);
    const line = `FORECAST → ${LANES[G.forecastLane]}: ${fc.cardName} (cost ${fc.cost})`
      + (fc.damage ? ` deals ${fc.damage}${fc.snuff ? `, SNUFFS the spirit (+Echo), overflow ${fc.overflow}` : ''}` : '')
      + (fc.block ? `, +${fc.block} block` : '') + (fc.heal ? `, heal +${fc.heal}` : '')
      + (fc.draw ? `, draw ${fc.draw}` : '')
      + ` · light ${fc.lightBefore.join('/')}→${fc.lightAfter.join('/')} · ember ${G.energy}→${fc.energyAfter}`
      + (fc.notes.length ? ` · ${fc.notes.join(' · ')}` : '')
      + ` · press ${['Q', 'W', 'E'][G.forecastLane]} to play`;
    let size = 14;
    ctx.font = `700 ${size}px Georgia, serif`;
    while (ctx.measureText(line).width > 1240 && size > 10) { size -= 0.5; ctx.font = `700 ${size}px Georgia, serif`; }
    txt(line, 640, 784, size, '#ffd76b', 'center', 700);
  }
}

// ---------- title ----------
function drawTitle() {
  drawBattle(); // live table behind the title
  ctx.fillStyle = 'rgba(7,9,20,0.72)'; ctx.fillRect(0, 0, W, H);
  panel(240, 60, 800, 648, 'rgba(13,16,34,0.96)', '#c9a24d');
  lantern(360, 176, 34, 3); lantern(920, 176, 34, 3); lantern(640, 150, 26, 2, '#c99aff');
  txt('LANTERNFALL', 640, 196, 64, '#ffd76b', 'center', 900);
  txt('D U E L S', 640, 248, 34, '#fff6dd', 'center', 800);
  wrap('FORECAST every play: exact damage, block and light before you commit. Every card lights its lane, darkens the others — snuffed spirits return as Echoes.',
    640, 286, 720, 18, '#e8e2d0', 24, 'center', 600);
  // volume strip
  const vol = [['1,080', 'cards in the catalogue', '6 suits × 30 roles × 6 tiers'],
    ['3 ACTS', '24 campaign nodes', 'duels · elites · bosses · events'],
    ['60', 'story events', 'Rest · Shop · 48 relics · 36 oaths'],
    ['ASC 10', 'ascension ladder', '10 difficulty levels to climb']];
  vol.forEach(([big, label, sub], i) => {
    const x = 272 + i * 188;
    rr(x, 330, 176, 96, 12); ctx.fillStyle = '#171c33'; ctx.fill();
    ctx.strokeStyle = '#4a5578'; ctx.stroke();
    txt(big, x + 88, 362, 38, '#ffb347', 'center', 900);
    txt(label, x + 88, 392, 13.5, '#fff6dd', 'center', 700);
    wrap(sub, x + 88, 410, 164, 11, '#8d97bb', 13, 'center', 500);
  });
  const modes = [
    ['▶  CAMPAIGN 3 ACTS (Enter)', () => { const a = G.ascension; newRun('campaign', 20261218); G.ascension = a; enterNode(0); }],
    ['DRAFT GAUNTLET (G)', () => startGauntletDraft()],
    ['ENDLESS NIGHT (N)', () => { newRun('endless', (Date.now() % 100000) | 0); startDuel(ri(0, 11)); }],
    ['PUZZLE DUELS ×12 (P)', () => { G.screen = 'puzzles'; }],
    ['DAILY SEED (D)', () => { const d = new Date(); const seed = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); newRun('daily', seed); startDuel(seed % 12); }],
    ['MAP + COLLECTION (C)', () => { G.screen = 'campaign'; }],
    ['CODEX (K)', () => { G.prevScreen = 'title'; G.screen = 'codex'; }],
    ['DECK VIEWER (V)', () => { G.prevScreen = 'title'; G.screen = 'deck'; }],
  ];
  modes.forEach(([label, fn], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    button(292 + col * 238, 440 + row * 46, 228, 38, label.replace('▶  ', ''), fn, i === 0 ? '#ffd76b' : '#8d97bb', 13);
  });
  txt(`Keys 1–7 select · Q/W/E play · ←/→ forecast lane · Space end turn · K codex · V deck · Ascension ${G.ascension}/10 (change on map)`,
    640, 592, 13, '#b9c2e0', 'center', 600);
  // suit legend
  SUITS.forEach((s, i) => {
    const x = 352 + i * 116;
    suitIcon(s, x, 620, 12);
    txt(s.name, x, 642, 13, s.color, 'center', 800);
  });
  txt('Ember burns · Tide frosts · Thorn poisons · Gale draws · Stone wards · Moon weakens',
    640, 666, 13, '#8d97bb', 'center', 500);
  txt('Opponent hand as backs with count · intent spirits face-up HP/ATK · both life totals always visible',
    640, 690, 12.5, '#6b7595', 'center', 500);
}

// ---------- campaign map (3 acts, 24 nodes) + collection ----------
function drawCampaign() {
  txt('CAMPAIGN — THE LONG NIGHT ROAD', 40, 40, 29, '#ffd76b', 'left', 900);
  txt(`3 ACTS · 24 NODES · ${G.campaignDone}/24 cleared · deck ${G.deck.length || 22} cards · relics ${G.relics.length}/48 · life ${G.playerHp}/${G.playerMaxHp} · ${G.gold} gold`,
    40, 70, 15, '#b9c2e0', 'left', 600);
  panel(32, 86, 820, 574);
  const typeIcon = { duel: '⚔', elite: '★', boss: '♛', event: '?', rest: '☾', shop: '◆' };
  const typeLabel = { duel: 'Duel', elite: 'ELITE', boss: 'BOSS', event: 'Event', rest: 'Rest', shop: 'Shop' };
  for (let act = 0; act < 3; act++) {
    const colX = 58 + act * 272;
    txt(ACT_NAMES[act], colX + 118, 112, 14.5, ['#ffb347', '#3cb6ff', '#c99aff'][act], 'center', 900);
    // vertical path
    ctx.strokeStyle = '#4a5578'; ctx.lineWidth = 3; ctx.setLineDash([7, 7]);
    ctx.beginPath(); ctx.moveTo(colX + 34, 140); ctx.lineTo(colX + 34, 140 + 7 * 64); ctx.stroke();
    ctx.setLineDash([]);
    for (let r = 0; r < 8; r++) {
      const i = act * 8 + r, node = MAP_NODES[i];
      const x = colX + 34, y = 140 + r * 64;
      const done = i < G.campaignDone, current = i === G.campaignDone;
      const combat = node.foe != null;
      const d = combat ? DUELISTS[node.foe] : null;
      ctx.beginPath(); ctx.arc(x, y, node.type === 'boss' ? 25 : 21, 0, 7);
      ctx.fillStyle = done ? '#2c4d2c' : current ? '#4d3a05' : '#171c33'; ctx.fill();
      ctx.strokeStyle = node.type === 'boss' ? '#e05252' : node.type === 'elite' ? '#ffb347'
        : current ? '#ffd76b' : combat ? '#4a5578' : '#5fd35f';
      ctx.lineWidth = current ? 3.5 : 2; ctx.stroke();
      txt(done ? '✓' : typeIcon[node.type], x, y + 1, 18, '#fff6dd', 'center', 900);
      txt(`${i + 1}. ${typeLabel[node.type]}`, x + 34, y - 9, 13.5,
        node.type === 'boss' ? '#ff9a8a' : current ? '#ffd76b' : '#f2ead8', 'left', 800);
      const sub = combat ? `${d.name} · ${Math.round(d.baseHp * ACT_SCALE[act] * (node.type === 'elite' ? 1.2 : 1) * (1 + G.ascension * 0.06))} LIFE`
        : node.type === 'event' ? '60 story events' : node.type === 'rest' ? 'heal · upgrade + · cleanse' : 'cards · relics · services';
      txt(sub.length > 30 ? sub.slice(0, 29) + '…' : sub, x + 34, y + 11, 11, '#8d97bb', 'left', 600);
      hit(colX, y - 28, 252, 56, () => {
        if (!G.deck.length) { const a = G.ascension; newRun('campaign', 20261218); G.ascension = a; }
        enterNode(i);
      }, `node ${i}`);
    }
  }
  txt('Click any node: ⚔ duel · ★ elite · ♛ boss · ? event · ☾ rest · ◆ shop. Bosses end each act (nodes 8, 16, 24).',
    442, 642, 12.5, '#8d97bb', 'center', 500);
  // right column: ascension + collection + duelists
  panel(868, 86, 380, 118);
  txt(`ASCENSION ${G.ascension} / 10`, 892, 112, 19, '#ffd76b', 'left', 900);
  button(1086, 96, 44, 36, '−', () => { G.ascension = clamp(G.ascension - 1, 0, 10); }, '#8d97bb', 20);
  button(1140, 96, 44, 36, '+', () => { G.ascension = clamp(G.ascension + 1, 0, 10); }, '#ffd76b', 20);
  wrap(ASCENSIONS[G.ascension], 892, 146, 332, 12.5, '#b9c2e0', 16, 'left', 500);
  txt('Applies to campaign duels. Keys [ ] also change it.', 892, 188, 11.5, '#6b7595', 'left', 500);
  panel(868, 214, 380, 250);
  txt('COLLECTION — 1,080 CARDS', 892, 238, 18, '#ffd76b', 'left', 800);
  txt('6 suits × 30 roles × 6 tiers (Spark → Eternal) + upgraded (+) forms', 892, 260, 11.5, '#b9c2e0', 'left', 600);
  SUITS.forEach((su, i) => {
    const y = 276 + i * 18;
    suitIcon(su, 904, y, 10);
    txt(su.name, 922, y, 13, su.color, 'left', 800);
    txt('180 cards', 992, y, 12, '#f2ead8', 'left', 600);
    txt(su.flavor, 1062, y, 10.5, '#8d97bb', 'left', 500);
  });
  txt('30 roles: Striker · Guardian · Hexer · Mender · Swiftwing', 892, 392, 11, '#9aa5c4', 'left', 600);
  txt('Warden · Duelist · Sage · Pyre · Colossus · Echo · Leech', 892, 407, 11, '#9aa5c4', 'left', 600);
  txt('Rally · Shatter · Kindler · Thornwall · Gust · Mirror', 892, 422, 11, '#ffd76b', 'left', 600);
  txt('Oathkeeper · Bearer · Seer · Chainblade · Curse · Blessing', 892, 437, 11, '#a8e2ff', 'left', 600);
  txt('Sacrifice · Alchemist · Timekeeper · Pilgrim · Storm · Grave', 892, 452, 11, '#a8e2ff', 'left', 600);
  panel(868, 474, 380, 186);
  txt('ALL 24 DUELISTS · 48 RELICS · 36 OATHS', 892, 496, 14.5, '#ffd76b', 'left', 800);
  DUELISTS.forEach((d, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 892 + col * 186, y = 518 + row * 11.5;
    suitIcon(d.suit, x + 6, y, 5);
    txt(`${d.name}${d.boss ? ' ★' : ''}`, x + 16, y, 10, '#c9d2ea', 'left', 600);
  });
  button(40, 692, 220, 52, '← TITLE (Esc)', () => { G.screen = 'title'; }, '#8d97bb');
  button(280, 692, 320, 52, `CONTINUE — NODE ${Math.min(G.campaignDone + 1, 24)}/24 (Enter)`, () => {
    if (!G.deck.length) { const a = G.ascension; newRun('campaign', 20261218); G.ascension = a; }
    enterNode(Math.min(G.campaignDone, 23));
  });
  button(620, 692, 220, 52, 'CODEX (K)', () => { G.prevScreen = 'campaign'; G.screen = 'codex'; }, '#8d97bb');
  button(860, 692, 220, 52, 'DECK (V)', () => { G.prevScreen = 'campaign'; G.screen = 'deck'; }, '#8d97bb');
  button(1100, 692, 148, 52, 'PUZZLES (P)', () => { G.screen = 'puzzles'; }, '#8d97bb', 14);
  txt('FORECAST in battle shows exact damage/block/light · CHAIN same-suit combos · SEER foresight · curses removed at Rest/Shop.',
    640, 772, 13, '#6b7595', 'center', 500);
}

// ---------- victory / defeat ----------
function drawEnd(won) {
  drawBattle();
  ctx.fillStyle = won ? 'rgba(20,26,10,0.78)' : 'rgba(26,8,12,0.82)';
  ctx.fillRect(0, 0, W, H);
  lantern(640, 118, 40, won ? 3 : 0, won ? '#ffd76b' : '#5a3a3a');
  txt(won ? 'VICTORY' : 'DEFEAT', 640, 196, 62, won ? '#ffd76b' : '#ff8a6b', 'center', 900);
  txt(won ? `${G.foe.name}'s lantern goes dark. Yours burns on.`
      : `${G.foe.name} snuffs your lantern on turn ${G.turn}. The dark keeps this one.`,
    640, 240, 18, '#f2ead8', 'center', 600);
  txt(`Life ${G.playerHp}/${G.playerMaxHp} · duels won ${G.stats.duelsWon} · cards played ${G.stats.played} · damage dealt ${G.stats.damage} · block gained ${G.stats.blocked}`,
    640, 270, 14, '#b9c2e0', 'center', 600);
  if (won && G.rewardCards.length) {
    txt('DRAFT ONE CARD INTO YOUR DECK — last card is UPGRADED (+) (click, or keys 1–4):', 640, 306, 16, '#ffe3ae', 'center', 800);
    const cw = 168, ch = 232, gap = 22;
    const total = G.rewardCards.length * cw + (G.rewardCards.length - 1) * gap;
    G.rewardCards.forEach((id, i) => {
      const x = 640 - total / 2 + i * (cw + gap), y = 330;
      drawCardFace(cardById(id), x, y, cw, ch, { keyLabel: String(i + 1) });
      hit(x, y, cw, ch, () => { claimReward(id); nextDuel(); }, `reward ${i}`);
    });
    if (G.rewardRelic) {
      rr(340, 578, 600, 28, 14); ctx.fillStyle = 'rgba(13,16,34,0.92)'; ctx.fill();
      ctx.strokeStyle = '#c99aff'; ctx.lineWidth = 1.2; ctx.stroke();
      txt(`Relic earned: ${G.rewardRelic.name} — ${G.rewardRelic.text} (claimed with your draft)`,
        640, 592, 14, '#c99aff', 'center', 700);
    }
    button(390, 620, 240, 52, 'SKIP DRAFT', () => { claimReward(null); nextDuel(); }, '#8d97bb');
    button(650, 620, 280, 52, G.mode === 'campaign' && G.node >= 23 ? 'FINISH CAMPAIGN →' : G.mode === 'campaign' ? 'NEXT NODE →' : 'NEXT DUEL →',
      () => { claimReward(G.rewardCards[0]); nextDuel(); });
  } else if (won) {
    button(490, 420, 300, 56, 'NEXT DUEL →', () => nextDuel());
  } else {
    txt(G.mode === 'puzzle' ? PUZZLES[G.puzzleIdx].hint : 'Tip: light a lane BEFORE striking from it; guard from lit lanes so block is not halved.',
      640, 330, 16, '#ffe3ae', 'center', 600);
    button(340, 400, 280, 56, 'RETRY DUEL (R)', () => {
      G.playerHp = G.playerMaxHp;
      if (G.mode === 'puzzle') startPuzzle(G.puzzleIdx);
      else startDuel(G.foe.idx);
    });
    button(660, 400, 280, 56, 'CAMPAIGN MAP (C)', () => { G.screen = 'campaign'; }, '#8d97bb');
    button(490, 478, 300, 52, 'TITLE (Esc)', () => { G.screen = 'title'; }, '#8d97bb');
  }
  if (won) button(490, 692, 300, 48, 'CAMPAIGN MAP (C)', () => { G.screen = 'campaign'; }, '#8d97bb');
}

// ---------- event / rest / shop / codex / deck viewer ----------
function nodeHeader(title, sub) {
  txt(title, 640, 64, 34, '#ffd76b', 'center', 900);
  txt(sub, 640, 102, 15, '#b9c2e0', 'center', 600);
  txt(`ACT ${['I', 'II', 'III'][G.act - 1]} · NODE ${G.node + 1}/24 · life ${G.playerHp}/${G.playerMaxHp} · ${G.gold} gold · deck ${G.deck.length} · relics ${G.relics.length}/48`,
    640, 128, 13.5, '#8d97bb', 'center', 700);
}
function drawEvent() {
  const ev = G.event || EVENTS[0];
  panel(240, 40, 800, 660, 'rgba(13,16,34,0.97)', '#c9a24d');
  lantern(640, 118, 30, 3, '#c99aff');
  txt('?  STORY EVENT', 640, 172, 15, '#c99aff', 'center', 900);
  txt(ev.title, 640, 204, 27, '#fff6dd', 'center', 900);
  wrap(ev.text, 640, 248, 700, 16, '#e8e2d0', 23, 'center', 500);
  txt(`ACT ${['I', 'II', 'III'][G.act - 1]} · NODE ${G.node + 1}/24 · life ${G.playerHp}/${G.playerMaxHp} · ${G.gold} gold · deck ${G.deck.length} cards · 60 events in the road`,
    640, 322, 13, '#8d97bb', 'center', 700);
  ev.choices.forEach((c, i) => {
    button(340, 356 + i * 78, 600, 62, `${i + 1}. ${c.label}`, () => {
      applyEventChoice(c); G.eventsDone++; advanceNode();
    }, i === 0 ? '#ffd76b' : '#8d97bb', 15);
  });
  if (G.lastEventResult) txt(`Last event: ${G.lastEventResult}`.slice(0, 110), 640, 612, 12.5, '#8affa8', 'center', 600);
  button(490, 632, 300, 44, 'CAMPAIGN MAP (C)', () => { G.screen = 'campaign'; }, '#8d97bb', 14);
}
function drawRest() {
  panel(240, 40, 800, 660, 'rgba(13,20,34,0.97)', '#5fd35f');
  lantern(640, 118, 30, 2, '#5fd35f');
  txt('☾  REST SITE', 640, 172, 15, '#5fd35f', 'center', 900);
  txt('The lanterns dim. You may do ONE thing.', 640, 206, 26, '#fff6dd', 'center', 900);
  const healAmt = Math.round(G.playerMaxHp * 0.3);
  const curses = G.deck.filter(id => cardById(id).kind === 'curse').length;
  const unupgraded = G.deck.filter(id => !isUpgraded(id)).length;
  txt(`ACT ${['I', 'II', 'III'][G.act - 1]} · NODE ${G.node + 1}/24 · life ${G.playerHp}/${G.playerMaxHp} · deck ${G.deck.length} (${unupgraded} not upgraded, ${curses} curse${curses === 1 ? '' : 's'})`,
    640, 244, 14, '#b9c2e0', 'center', 700);
  const opts = [
    [`1. Rest — heal ${healAmt} life (30% of max)`, () => { const a = healPlayer(healAmt); G.lastEventResult = `Rested: healed ${a} (now ${G.playerHp}/${G.playerMaxHp}).`; say(G.lastEventResult); advanceNode(); }],
    ['2. Reforge — upgrade a random deck card to its (+) form', () => { const n = upgradeRandomCard(); G.lastEventResult = n ? `Upgraded ${n} at the rest site.` : `All cards upgraded — healed ${healPlayer(10)} instead.`; say(G.lastEventResult); advanceNode(); }],
    [`3. Cleanse — remove a Curse card${curses ? '' : ' (none: heal 12 instead)'}`, () => { const n = removeCurseCard(); G.lastEventResult = n ? `Curse removed at rest: ${n}.` : `No curse — healed ${healPlayer(12)} instead.`; say(G.lastEventResult); advanceNode(); }],
  ];
  opts.forEach(([label, fn], i) => button(340, 300 + i * 86, 600, 68, label, fn, i === 0 ? '#ffd76b' : '#8d97bb', 16));
  button(490, 592, 300, 48, 'CAMPAIGN MAP (C)', () => { G.screen = 'campaign'; }, '#8d97bb', 14);
}
function shopLabel(it) {
  if (it.type === 'card') { const c = cardById(it.id); return `${c.name} (tier ${c.tier}, cost ${c.cost})`; }
  if (it.type === 'upgraded') { const c = cardById(it.id); return `${c.name} UPGRADED (tier ${c.tier}, value ${c.value})`; }
  if (it.type === 'relic') return 'Random relic (48 to collect)';
  if (it.type === 'heal') return `Heal ${it.amt} life`;
  if (it.type === 'upgrade') return 'Upgrade a random deck card (+)';
  return 'Remove a Curse card from your deck';
}
function buyShopItem(it) {
  if (it.sold || G.gold < it.price) { say(it.sold ? 'Already sold.' : `Not enough gold: need ${it.price}, have ${G.gold}.`); return false; }
  G.gold -= it.price; it.sold = true;
  let msg = '';
  if (it.type === 'card' || it.type === 'upgraded') { G.deck.push(it.id); if (isUpgraded(it.id)) G.upgradesDone++; msg = `Bought ${cardById(it.id).name} for ${it.price} gold (deck ${G.deck.length}).`; }
  else if (it.type === 'relic') msg = `Bought relic: ${gainRandomRelic()} for ${it.price} gold.`;
  else if (it.type === 'heal') msg = `Healed ${healPlayer(it.amt)} for ${it.price} gold (now ${G.playerHp}/${G.playerMaxHp}).`;
  else if (it.type === 'upgrade') { const n = upgradeRandomCard(); msg = n ? `Upgraded ${n} for ${it.price} gold.` : `Nothing to upgrade — healed ${healPlayer(10)} instead.`; }
  else { const n = removeCurseCard(); msg = n ? `Curse removed: ${n}, for ${it.price} gold.` : `No curse in deck — healed ${healPlayer(10)} instead.`; }
  G.lastEventResult = msg; logLine(msg); say(msg);
  return true;
}
function drawShop() {
  nodeHeader('◆  LANTERN SHOP', 'Cards, relics and services. Gold comes from victories and events.');
  G.shopItems.forEach((it, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 150 + col * 510, y = 170 + row * 128;
    panel(x, y, 470, 108, it.sold ? 'rgba(20,24,40,0.9)' : 'rgba(16,20,38,0.95)', it.sold ? '#3a4260' : '#c9a24d');
    txt(`${i + 1}. ${shopLabel(it)}`, x + 24, y + 30, 16, it.sold ? '#6b7595' : '#fff6dd', 'left', 800);
    txt(it.sold ? 'SOLD' : `${it.price} gold${G.gold < it.price ? ' — not enough gold' : ''}`,
      x + 24, y + 58, 14, it.sold ? '#6b7595' : '#ffd76b', 'left', 800);
    if (!it.sold) button(x + 300, y + 62, 146, 36, `BUY ${it.price}g`, () => buyShopItem(it), '#ffd76b', 14);
  });
  if (G.lastEventResult) txt(G.lastEventResult.slice(0, 115), 640, 576, 13, '#8affa8', 'center', 600);
  button(400, 612, 220, 52, 'LEAVE SHOP →', () => advanceNode());
  button(660, 612, 220, 52, 'MAP (C)', () => { G.screen = 'campaign'; }, '#8d97bb');
}
const CODEX = [
  ['FORECAST', 'Select/hover a card: every lane bar shows the EXACT damage, block, heal, draw, light change and ember after — including snuff + Echo and overflow. ←/→ picks the forecast lane, Q/W/E plays.'],
  ['Light / Dark', 'Playing a card lights its lane (+1, max 3) and darkens the others (−1). Damage gains +lane light. Block from a lane that was DARK is halved; intent spirits in dark lanes hit +2.'],
  ['Echo', 'Snuff an intent spirit and it returns to your hand as an Echo card dealing value + twice lane light.'],
  ['Oath', 'Each duel deals 1 of 36 Oath contracts. Keep it for +10 life on victory.'],
  ['CHAIN', 'Chainblade/Stormcaller gain +3 per consecutive same-suit card played before them this turn. The counter sits in your strip.'],
  ['SEER / Foresight', 'Seer cards draw, block, and bank FORESIGHT: your next damaging card deals +that much. Forecast includes it.'],
  ['Curse', 'Cursebrand cards hit hard but cost life and exhaust. Events may add curses to your deck — remove them at Rest/Shop.'],
  ['Blessing / Sacrifice', 'Blessing heals + block + ward. Sacrifice trades life for a huge strike and +1 ember.'],
  ['Upgraded (+)', 'Upgraded cards keep their cost, gain +50% value (+2). Earn them from draft rewards, Rest, Shop and events. Gold border, name ends in +.'],
  ['Acts / Ascension', 'Campaign = 3 acts, 24 nodes (duel/elite/boss + Event/Rest/Shop). Ascension 0–10 raises foe life/ATK/hand and dims your start.'],
  ['Statuses', 'Burn/poison tick on the duelist; frost/weak soften intent ATK; vulnerable = +50% damage taken; ward negates a whole hit.'],
  ['Piles & ember', '3 ember per turn. Draw 5; played cards discard, exhaust cards leave the duel. Block expires each turn.'],
];
function drawCodex() {
  panel(140, 36, 1000, 728, 'rgba(13,16,34,0.97)', '#c9a24d');
  txt('CODEX — KEYWORDS & SYSTEMS', 640, 74, 30, '#ffd76b', 'center', 900);
  txt('1,080 cards · 30 roles · 3 acts / 24 nodes · 60 events · Ascension 0–10 · 48 relics · 36 oaths', 640, 106, 14, '#b9c2e0', 'center', 700);
  CODEX.forEach(([head, body], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 180 + col * 500, y = 146 + row * 88;
    txt(head, x, y, 16, '#ffb347', 'left', 900);
    wrap(body, x, y + 24, 460, 13, '#e8e2d0', 17, 'left', 500);
  });
  button(490, 692, 300, 48, 'CLOSE (Esc)', () => { G.screen = G.prevScreen || 'title'; }, '#8d97bb');
}
function drawDeck() {
  panel(140, 36, 1000, 728, 'rgba(13,16,34,0.97)', '#8d97bb');
  const deck = G.deck.length ? G.deck : starterDeck();
  const upg = deck.filter(id => isUpgraded(id)).length;
  const curses = deck.filter(id => cardById(id).kind === 'curse').length;
  txt(`DECK VIEWER — ${deck.length} CARDS`, 640, 74, 30, '#ffd76b', 'center', 900);
  txt(`${upg} upgraded (+) · ${curses} curse${curses === 1 ? '' : 's'} · ` +
    SUITS.map(su => `${su.name} ${deck.filter(id => cardById(id).suit === su).length}`).join(' · '),
    640, 106, 14, '#b9c2e0', 'center', 700);
  const sorted = [...deck].sort((a, b) => cardById(a).suit.name.localeCompare(cardById(b).suit.name)
    || cardCost(cardById(a)) - cardCost(cardById(b)) || cardById(a).name.localeCompare(cardById(b).name));
  const perCol = Math.ceil(sorted.length / 2);
  sorted.forEach((id, i) => {
    const c = cardById(id);
    const col = Math.floor(i / perCol), row = i % perCol;
    const x = 190 + col * 500, y = 146 + row * Math.min(30, 500 / Math.max(1, perCol));
    suitIcon(c.suit, x + 10, y, 8);
    txt(`${c.name}`, x + 28, y, 13.5, c.upgraded ? '#ffd76b' : c.kind === 'curse' ? '#c99aff' : '#f2ead8', 'left', 700);
    txt(`cost ${cardCost(c)} · value ${c.value} · ${c.role.noun}`, x + 430, y, 11.5, '#8d97bb', 'right', 600);
  });
  button(490, 692, 300, 48, 'CLOSE (Esc)', () => { G.screen = G.prevScreen || 'title'; }, '#8d97bb');
}

// ---------- draft gauntlet ----------
function drawDraft() {
  txt('DRAFT GAUNTLET', 640, 70, 44, '#ffd76b', 'center', 900);
  txt(`Pick ${G.draftPicks + 1} of 12 — choose one card (click or 1–3). Deck so far: ${G.deck.length} cards.`,
    640, 112, 17, '#f2ead8', 'center', 600);
  const cw = 196, ch = 272, gap = 36;
  const total = 3 * cw + 2 * gap;
  G.draftPool.forEach((id, i) => {
    const x = 640 - total / 2 + i * (cw + gap), y = 160;
    drawCardFace(cardById(id), x, y, cw, ch, { keyLabel: String(i + 1) });
    hit(x, y, cw, ch, () => draftPick(id), `draft ${i}`);
  });
  // deck composition summary
  const bySuit = SUITS.map(s => G.deck.filter(id => cardById(id).suit === s).length);
  txt('Deck by suit: ' + SUITS.map((s, i) => `${s.name} ${bySuit[i]}`).join(' · '),
    640, 492, 15, '#b9c2e0', 'center', 600);
  wrap('A balanced draft lights lanes and guards the dark: strikers to finish, guardians and wardens to survive intent spirits, a hexer or two for burn/poison/frost, sages to keep cards flowing.',
    640, 532, 820, 15, '#8d97bb', 21, 'center', 500);
  button(490, 620, 300, 52, 'TITLE (Esc)', () => { G.screen = 'title'; }, '#8d97bb');
}
function draftPick(id) {
  G.deck.push(id); G.draftPicks++; sfx.play();
  logLine(`Drafted ${cardById(id).name}.`);
  if (G.draftPicks >= 12) {
    say('Draft complete: 12 cards. First gauntlet duel begins.');
    startDuel(ri(0, 11));
  } else {
    const cap = 2 + Math.floor(G.draftPicks / 3);
    G.draftPool = [randomCardId(1, cap), randomCardId(1, cap + 1), randomCardId(2, cap + 1)];
  }
}

// ---------- puzzles list / help ----------
function drawPuzzles() {
  txt('PUZZLE DUELS — WIN THIS TURN', 640, 62, 38, '#ffd76b', 'center', 900);
  txt(`${G.puzzlesDone}/12 solved. Fixed hand, fixed lantern light: find the lethal line.`,
    640, 100, 16, '#f2ead8', 'center', 600);
  PUZZLES.forEach((p, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = 120 + col * 360, y = 140 + row * 128;
    panel(x, y, 330, 108, i < G.puzzlesDone ? 'rgba(24,44,28,0.94)' : 'rgba(16,20,38,0.94)',
      i < G.puzzlesDone ? '#4db36b' : '#4a5578');
    lantern(x + 42, y + 48, 20, p.light[1]);
    txt(p.name, x + 78, y + 32, 16, '#fff6dd', 'left', 800);
    txt(`Foe ${p.foeHp} LIFE · ${p.energy} ember · light ${p.light.join('/')}${i < G.puzzlesDone ? ' · SOLVED ✓' : ''}`,
      x + 78, y + 58, 13, '#b9c2e0', 'left', 600);
    txt('Click to attempt', x + 78, y + 82, 12, '#8d97bb', 'left', 500);
    hit(x, y, 330, 108, () => { if (!G.deck.length) newRun('puzzle', 777); startPuzzle(i); }, `puzzle ${i}`);
  });
  button(490, 692, 300, 52, 'TITLE (Esc)', () => { G.screen = 'title'; }, '#8d97bb');
}
function drawHelp() {
  panel(240, 70, 800, 660, 'rgba(13,16,34,0.97)', '#c9a24d');
  txt('HOW TO DUEL', 640, 112, 36, '#ffd76b', 'center', 900);
  const lines = [
    ['The hook', 'Every card you play lights its lane (+1, max 3) and darkens the other two (−1, min 0).'],
    ['Strike from light', 'Attack damage gains +light of its lane. A blazing lane (3) adds +3 to every strike.'],
    ['Guard the dark', 'Block gained in a dark lane (light 0) is halved. Intent spirits in dark lanes hit +2 harder.'],
    ['Intent spirits', 'Face-up in each lane with HP/ATK. Your strikes hit the spirit first; overflow hits the duelist.'],
    ['Opponent hand', 'Shown as card backs with a count. They play refills into empty lanes each turn, then draw 2.'],
    ['Energy & piles', '3 ember per turn. Draw 5, discard what you play, exhaust removes Pyre/Colossus cards. Block expires.'],
    ['Statuses', 'Burn/poison tick on the duelist, frost/weak soften intent ATK, vulnerable +50% damage, ward negates a hit.'],
    ['Controls', '1–7 select · Q/W/E play · ←/→ forecast lane · Space end turn · C map · K codex · V deck · M mute. FORECAST bars are exact.'],
    ['Modes', 'Campaign 3 acts/24 nodes (Event/Rest/Shop between duels) · Draft Gauntlet · Endless · 12 Puzzles · Daily. Ascension 0–10 on the map.'],
    ['Echoes & Oaths', 'Snuffed spirits return to your hand as Echo cards. Each duel deals 1 of 36 Oath contracts; keep it for +10 life.'],
    ['Content', '1,080 cards (6×30×6) + upgraded (+) forms · 60 events · 24 duelists · 48 relics · 36 oaths. K codex, V deck viewer.'],
  ];
  lines.forEach(([head, body], i) => {
    const y = 154 + i * 45;
    txt(head, 290, y, 16, '#ffb347', 'left', 800);
    wrap(body, 480, y - 8, 520, 14.5, '#e8e2d0', 19, 'left', 500);
  });
  button(490, 652, 300, 52, 'CLOSE (Esc)', () => { G.screen = G.foe && G.foeHp > 0 && G.playerHp > 0 ? 'battle' : 'title'; }, '#8d97bb');
}

// ---------- deterministic screenshot presets (?shot=) ----------
function presetBattle() {
  const keepAsc = G.ascension;
  newRun('campaign', 20261218);
  G.ascension = 2; G.gold = 145;
  G.node = 5; G.campaignDone = 5; G.act = 1;
  G.relics = [0, 5, 7, 13];
  G.playerMaxHp = 78; G.playerHp = 57;
  G.deck = starterDeck().concat([randomCardId(2, 3), randomCardId(3, 3) + UPG,
    720 + 2 * 60 + 2 * 6 + 0, randomCardId(1, 2)]); // incl. an upgraded (+) and a Cursebrand
  startDuel(MAP_NODES[5].foe, { act: 1, nodeType: 'duel' });
  G.node = 5; G.campaignDone = 5;
  // Compose a readable mid-battle: turn 3, one lane blazing, one dark.
  G.turn = 3; G.energy = 2; G.maxEnergy = 3; G.block = 9;
  G.light = [3, 1, 0];
  G.foeHp = 31; G.foeMaxHp = 46; G.foeHand = 5;
  G.fStatus = { burn: 3, poison: 2, frost: 0, weak: 1, vuln: 0 };
  G.pStatus = { ward: 1 };
  G.intents = [
    { name: 'Thorn Imp', suit: SUITS[2], lane: 0, hp: 7, maxHp: 14, atk: 6 },
    { name: 'Bell Ghost', suit: SUITS[5], lane: 1, hp: 12, maxHp: 12, atk: 8 },
    { name: 'Fog Hound', suit: SUITS[1], lane: 2, hp: 9, maxHp: 16, atk: 7 },
  ];
  G.oath = OATHS[2]; G.snuffed = 2; G.echoesClaimed = 1; G.oathProgress = 2; G.oathDone = false;
  G.hand = [
    360 + 2 * 60 + 1,          // Thorn Echo Spirit tier 2 — claimed from a snuffed spirit
    720 + 3 * 60 + 1 * 6 + 2,  // Gale Chainblade tier 3 — selected, CHAIN x2 live
    4 * 60 + 1 * 6 + 1,        // Stone Guardian tier 2, cost 1
    720 + 5 * 60 + 0 * 6 + 2,  // Moon Seer tier 3 (FORESIGHT)
    0 * 60 + 0 * 6 + 2,        // Ember Striker tier 3, cost 2
    720 + 1 * 60 + 3 * 6 + 1 + UPG, // Tide Blessing tier 2, UPGRADED (+)
    2 * 60 + 2 * 6 + 2,        // Thorn Hexer tier 3
  ];
  G.chainSuit = 'gale'; G.chainCount = 2; G.foresight = 0; G.forecastLane = 0;
  G.drawPile = G.deck.slice(0, 11); G.discard = G.deck.slice(11, 16); G.exhausted = [G.deck[16]];
  G.lanesPlayed = [[0 * 60 + 0 * 6 + 0], [3 * 60 + 4 * 6 + 0, 5 * 60 + 7 * 6 + 0], []];
  G.sel = 1;
  G.log = ['FORECAST: Chainblade into West = 19 DMG, snuff + Echo.',
    'Echo claimed: Bramble Echo Spirit joins your hand.'];
  G.screen = 'battle'; G.msgT = 0;
}
function applyShot(shot) {
  if (shot === 'title') { presetBattle(); G.screen = 'title'; }
  else if (shot === 'battle') { presetBattle(); }
  else if (shot === 'campaign') {
    presetBattle();
    G.campaignDone = 9; G.node = 9; G.act = 2; G.ascension = 3;
    G.playerHp = 64; G.playerMaxHp = 78;
    G.screen = 'campaign';
  } else if (shot === 'victory') {
    presetBattle();
    G.foeHp = 0; G.stats = { played: 14, damage: 63, blocked: 28, duelsWon: 3 };
    G.rewardCards = [0 * 60 + 9 * 6 + 3, 1 * 60 + 5 * 6 + 3, 720 + 5 * 60 + 8 * 6 + 2 + UPG];
    G.rewardRelic = RELICS[5];
    G.screen = 'victory';
  } else if (shot === 'defeat') {
    presetBattle(); G.playerHp = 0; G.screen = 'defeat';
  } else if (shot === 'event') { presetBattle(); enterNode(1); }
  else if (shot === 'rest') { presetBattle(); enterNode(4); }
  else if (shot === 'shop') { presetBattle(); G.gold = 220; enterNode(6); }
  else if (shot === 'codex') { presetBattle(); G.prevScreen = 'battle'; G.screen = 'codex'; }
  else if (shot === 'deck') { presetBattle(); G.prevScreen = 'battle'; G.screen = 'deck'; }
}

// ---------- input ----------
function toGame(e) {
  const r = canvas.getBoundingClientRect();
  return [(e.clientX - r.left - viewOx) / viewScale, (e.clientY - r.top - viewOy) / viewScale];
}
canvas.addEventListener('mousemove', e => {
  const [x, y] = toGame(e); G.mouseX = x; G.mouseY = y;
  G.hover = -1;
  for (const hb of hitboxes) {
    if (x >= hb.x && x <= hb.x + hb.w && y >= hb.y && y <= hb.y + hb.h && hb.label.startsWith('hand ')) {
      G.hover = Number(hb.label.slice(5));
    }
    if (G.screen === 'battle' && x >= hb.x && x <= hb.x + hb.w && y >= hb.y && y <= hb.y + hb.h && hb.label.startsWith('lane ')) {
      G.forecastLane = Number(hb.label.slice(5));
    }
  }
});
canvas.addEventListener('click', e => {
  const [x, y] = toGame(e); G.mouseX = x; G.mouseY = y;
  for (let i = hitboxes.length - 1; i >= 0; i--) {
    const hb = hitboxes[i];
    if (x >= hb.x && x <= hb.x + hb.w && y >= hb.y && y <= hb.y + hb.h) { hb.fn(); return; }
  }
  if (G.screen === 'title') { const a = G.ascension; newRun('campaign', 20261218); G.ascension = a; enterNode(0); }
});
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === ' ') e.preventDefault();
  if (k === 'm') { muted = !muted; say(muted ? 'Sound off.' : 'Sound on.'); return; }
  if (G.screen === 'title') {
    if (k === 'enter') { const a = G.ascension; newRun('campaign', 20261218); G.ascension = a; enterNode(0); }
    else if (k === 'g') startGauntletDraft();
    else if (k === 'n') { newRun('endless', (Date.now() % 100000) | 0); startDuel(ri(0, 23)); }
    else if (k === 'p') G.screen = 'puzzles';
    else if (k === 'd') { const d = new Date(); const seed = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); newRun('daily', seed); startDuel(seed % 24); }
    else if (k === 'c') G.screen = 'campaign';
    else if (k === 'k') { G.prevScreen = 'title'; G.screen = 'codex'; }
    else if (k === 'v') { G.prevScreen = 'title'; G.screen = 'deck'; }
    else if (k === 'h') G.screen = 'help';
    return;
  }
  if (G.screen === 'battle') {
    if (k >= '1' && k <= '7') {
      const i = Number(k) - 1;
      if (i < G.hand.length) {
        G.sel = i; sfx.select();
        const c = cardById(G.hand[i]);
        say(`${c.name}: ${c.text} Press Q, W or E for a lane.`);
      }
    } else if (k === 'q' || k === 'w' || k === 'e') {
      if (G.sel >= 0) playCard(G.sel, 'qwe'.indexOf(k));
      else say('Select a card first (keys 1–7 or click).');
    } else if (k === 'arrowleft') { G.forecastLane = (G.forecastLane + 2) % 3; e.preventDefault(); }
    else if (k === 'arrowright') { G.forecastLane = (G.forecastLane + 1) % 3; e.preventDefault(); }
    else if (k === ' ' || k === 'enter') endTurn();
    else if (k === 'c') G.screen = 'campaign';
    else if (k === 'k') { G.prevScreen = 'battle'; G.screen = 'codex'; }
    else if (k === 'v') { G.prevScreen = 'battle'; G.screen = 'deck'; }
    else if (k === 'h') G.screen = 'help';
    else if (k === 'escape') G.screen = 'title';
    else if (k === 'r') { G.playerHp = G.playerMaxHp; startDuel(G.foe.idx, G.currentDuelOpts || {}); }
    return;
  }
  if (G.screen === 'victory') {
    if (k >= '1' && k <= '4') {
      const id = G.rewardCards[Number(k) - 1];
      if (id != null) { claimReward(id); nextDuel(); }
    } else if (k === 'enter' || k === ' ') { claimReward(G.rewardCards[0] ?? null); nextDuel(); }
    else if (k === 'c') G.screen = 'campaign';
    else if (k === 'escape') G.screen = 'title';
    return;
  }
  if (G.screen === 'defeat') {
    if (k === 'r' || k === 'enter') {
      G.playerHp = G.playerMaxHp;
      if (G.mode === 'puzzle') startPuzzle(G.puzzleIdx); else startDuel(G.foe.idx, G.currentDuelOpts || {});
    } else if (k === 'c') G.screen = 'campaign';
    else if (k === 'escape') G.screen = 'title';
    return;
  }
  if (G.screen === 'draft') {
    if (k >= '1' && k <= '3') draftPick(G.draftPool[Number(k) - 1]);
    else if (k === 'escape') G.screen = 'title';
    return;
  }
  if (G.screen === 'campaign') {
    if (k === 'escape') G.screen = 'title';
    else if (k === 'p') G.screen = 'puzzles';
    else if (k === 'g') startGauntletDraft();
    else if (k === 'n') { newRun('endless', (Date.now() % 100000) | 0); startDuel(ri(0, 23)); }
    else if (k === 'k') { G.prevScreen = 'campaign'; G.screen = 'codex'; }
    else if (k === 'v') { G.prevScreen = 'campaign'; G.screen = 'deck'; }
    else if (k === '[') G.ascension = clamp(G.ascension - 1, 0, 10);
    else if (k === ']') G.ascension = clamp(G.ascension + 1, 0, 10);
    else if (k === 'enter') {
      if (!G.deck.length) { const a = G.ascension; newRun('campaign', 20261218); G.ascension = a; }
      enterNode(Math.min(G.campaignDone, 23));
    }
    return;
  }
  if (G.screen === 'event') {
    if (k >= '1' && k <= '3') { const c = (G.event || EVENTS[0]).choices[Number(k) - 1]; if (c) { applyEventChoice(c); G.eventsDone++; advanceNode(); } }
    else if (k === 'c') G.screen = 'campaign';
    else if (k === 'k') { G.prevScreen = 'event'; G.screen = 'codex'; }
    else if (k === 'v') { G.prevScreen = 'event'; G.screen = 'deck'; }
    return;
  }
  if (G.screen === 'rest') {
    if (k === '1') { const a = healPlayer(Math.round(G.playerMaxHp * 0.3)); G.lastEventResult = `Rested: healed ${a}.`; say(G.lastEventResult); advanceNode(); }
    else if (k === '2') { const n = upgradeRandomCard(); G.lastEventResult = n ? `Upgraded ${n} at the rest site.` : `All upgraded — healed ${healPlayer(10)}.`; say(G.lastEventResult); advanceNode(); }
    else if (k === '3') { const n = removeCurseCard(); G.lastEventResult = n ? `Curse removed at rest: ${n}.` : `No curse — healed ${healPlayer(12)}.`; say(G.lastEventResult); advanceNode(); }
    else if (k === 'c') G.screen = 'campaign';
    return;
  }
  if (G.screen === 'shop') {
    if (k >= '1' && k <= '6') { const it = G.shopItems[Number(k) - 1]; if (it) buyShopItem(it); }
    else if (k === 'enter' || k === 'escape') advanceNode();
    else if (k === 'c') G.screen = 'campaign';
    return;
  }
  if (G.screen === 'codex' || G.screen === 'deck') {
    if (k === 'escape' || k === 'k' || k === 'v') G.screen = G.prevScreen || 'title';
    return;
  }
  if (G.screen === 'puzzles' || G.screen === 'help') {
    if (k === 'escape') G.screen = 'title';
    return;
  }
});

// ---------- main loop ----------
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  if (G.flashT > 0) G.flashT -= dt;
  if (G.msgT > 0) G.msgT -= dt;
  G.floaters = G.floaters.filter(f => (f.t += dt) < 1.3);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#07091a'; ctx.fillRect(0, 0, innerWidth, innerHeight);
  ctx.translate(viewOx, viewOy); ctx.scale(viewScale, viewScale);
  if (G.shake > 0) {
    ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
    G.shake = Math.max(0, G.shake - dt * 26);
  }
  hitboxes = [];
  drawBackground();
  if (G.screen === 'title') drawTitle();
  else if (G.screen === 'battle') drawBattle();
  else if (G.screen === 'campaign') drawCampaign();
  else if (G.screen === 'victory') drawEnd(true);
  else if (G.screen === 'defeat') drawEnd(false);
  else if (G.screen === 'draft') drawDraft();
  else if (G.screen === 'puzzles') drawPuzzles();
  else if (G.screen === 'event') drawEvent();
  else if (G.screen === 'rest') drawRest();
  else if (G.screen === 'shop') drawShop();
  else if (G.screen === 'codex') drawCodex();
  else if (G.screen === 'deck') drawDeck();
  else if (G.screen === 'help') { if (G.foe) drawBattle(); drawHelp(); }
  // floating combat text
  for (const f of G.floaters) {
    ctx.globalAlpha = 1 - f.t / 1.3;
    txt(f.text, f.x, f.y - f.t * 44, 22, f.color, 'center', 900);
    ctx.globalAlpha = 1;
  }
  if (G.msg && G.msgT > 0 && G.screen === 'battle') {
    ctx.font = '600 14px Georgia, serif';
    const w = Math.min(1100, ctx.measureText(G.msg).width + 36);
    rr(640 - w / 2, 108 - 34, w, 30, 15);
    ctx.fillStyle = 'rgba(13,16,34,0.88)'; ctx.fill();
    ctx.strokeStyle = '#c9a24d'; ctx.lineWidth = 1.2; ctx.stroke();
    txt(G.msg, 640, 89, 14, '#ffe3ae', 'center', 600);
  }
  requestAnimationFrame(frame);
}

// ---------- boot + test probe ----------
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) applyShot(shot);
else { presetBattle(); G.screen = 'title'; }
window.__card = () => ({
  screen: G.screen, mode: G.mode, turn: G.turn,
  playerHp: G.playerHp, playerMaxHp: G.playerMaxHp, block: G.block,
  energy: G.energy, foeHp: G.foeHp, foeMaxHp: G.foeMaxHp,
  foeName: G.foe ? G.foe.name : null, foeHand: G.foeHand,
  hand: G.hand.length, handIds: [...G.hand], sel: G.sel,
  lanesLight: [...G.light],
  intents: G.intents.map(s => (s ? { name: s.name, hp: s.hp, atk: s.atk } : null)),
  catalogue: CATALOGUE.length, duelists: DUELISTS.length,
  relics: RELICS.length, relicsOwned: G.relics.length,
  campaignNodes: CAMPAIGN_NODES.length, campaignDone: G.campaignDone, node: G.node,
  puzzles: PUZZLES.length, deck: G.deck.length,
  drawPile: G.drawPile.length, discard: G.discard.length, exhausted: G.exhausted.length,
  rewardCards: G.rewardCards.length, rewardIds: [...G.rewardCards],
  oaths: OATHS.length, oath: G.oath ? G.oath.text : null,
  oathProgress: G.oathProgress, oathDone: G.oathDone, echoesClaimed: G.echoesClaimed, snuffed: G.snuffed,
  acts: 3, events: EVENTS.length, ascension: G.ascension, gold: G.gold,
  act: G.act, nodeType: G.nodeType, elite: G.elite, foeLabel: G.foeLabel,
  forecastLane: G.forecastLane, chainSuit: G.chainSuit, chainCount: G.chainCount,
  foresight: G.foresight, deckIds: [...G.deck],
  upgradedInDeck: G.deck.filter(id => isUpgraded(id)).length,
  cursesInDeck: G.deck.filter(id => cardById(id).kind === 'curse').length,
  upgradesDone: G.upgradesDone, eventsDone: G.eventsDone,
  eventTitle: G.event ? G.event.title : null,
  eventChoices: G.event ? G.event.choices.map(c => c.label) : [],
  lastEventResult: G.lastEventResult,
  shopItems: G.shopItems.map(it => ({ type: it.type, price: it.price, sold: it.sold })),
  forecast: [0, 1, 2].map(l => { const i = G.sel >= 0 ? G.sel : G.hover; return i >= 0 ? forecastFor(i, l) : null; }),
  handCards: G.hand.map(id => { const c = cardById(id); return { id, name: c.name, kind: c.kind, value: c.value, cost: cardCost(c), upgraded: !!c.upgraded }; }),
});
requestAnimationFrame(frame);
