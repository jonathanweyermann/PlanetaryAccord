import { Diplomacy, STANCE } from './diplomacy.mjs';
import { PERSONALITIES, advanceDiplomaticAI, intrusionScore, tradeValue } from './diplomacy-ai.mjs';
import { Navigation, pointSegmentDistance, segmentGap } from './navigation.mjs';
import { createPlanet, LANDING_CLEARANCE, MAP_MIN, MAP_MAX } from './planet.mjs';
import { generateGatherables } from './gatherables.mjs';
import { createTerritoryMap, territoryOwner } from './territory.mjs';
import { CITADEL_DEPTH, CITADEL_RAMP_END, CITADEL_SHIELD_BASE, CITADEL_SHIELD_WALL_TOP, CITADEL_TOWER_PAD,
  CITADEL_WALL_RADIUS, CITADEL_WIDTH, citadelAt, citadelDeckRoute, citadelFoundationHeight, citadelGroundDepth, citadelLayout,
  citadelRidgeCuts, citadelShieldEntry, citadelSurface, citadelsOverlap, gradedCitadelHeight, nearestCitadelEdge } from './citadel.mjs';

export { randomFrom } from './planet.mjs';
export { territoryOwner } from './territory.mjs';
export const MAP_MIN_X = MAP_MIN;
export const MAP_MAX_X = MAP_MAX;
export const MAP_MIN_Z = MAP_MIN;
export const MAP_MAX_Z = MAP_MAX;
export const MAP_WIDTH = MAP_MAX - MAP_MIN;
export const MAP_DEPTH = MAP_WIDTH;
export const FOG_WIDTH = MAP_WIDTH;
export const FOG_DEPTH = MAP_DEPTH;
export const WALL_LENGTH = 2.45;
export const CITADEL_SHIELD = { name: 'Citadel Shield', cost: { metal: 320, energy: 140, crystal: 180, vent: 90 },
  time: 45, health: 1200, powerDraw: 1.5, rechargeDelay: 25, rechargeRate: 48 };
export const UNIT_REMAINS_LIFETIME = 90;
const CONTACT_SURVEY_TIME = 12;
const CONTACT_SURVEY_RADIUS = 26;
const DEPOSIT_BUILD_RADIUS = 2.65;
const BUILD_LINE_SPACING = 3;
const WALL_JOINT_RADIUS = 0.95;
const PATROL_SEARCH_MARGIN = 10;

export const RESOURCES = {
  metal: { name: 'Metal', color: '#fac579' },
  biomass: { name: 'Biomass', color: '#76dfad' },
  food: { name: 'Food', color: '#e9d88d' },
  energy: { name: 'Energy', color: '#73dcf1' },
  crystal: { name: 'Crystal', color: '#c9b6ff' },
  vent: { name: 'Geothermal charge', label: 'Geo', color: '#ffc29c' },
};

export const BIOMES = {
  plains: { name: 'Fertile plains', color: '#64794e', advantage: 'Farms and Hydroponics yield the most food', output: { farm: 1.3, hydro: 2.3 } },
  forest: { name: 'Forest', color: '#365c48', advantage: 'Higher food and biomass production', output: { farm: 0.99, hydro: 1.95, bio: 1.1 } },
  mountain: { name: 'Mountains', color: '#65747b', advantage: '+25% building health and higher mine output', durability: 1.25, output: { mine: 1.65 } },
  desert: { name: 'Desert', color: '#a48655', advantage: 'Solar Arrays generate the most energy', output: { solar: 2.4 } },
  crystal: { name: 'Crystal fields', color: '#656b94', advantage: '+25% construction speed and higher crystal output', buildSpeed: 1.25, output: { crystalTap: 1.6 } },
  volcanic: { name: 'Volcanic uplands', color: '#60464b', advantage: 'More geothermal and fusion output, lower Habitat upkeep', output: { habitat: -0.048, fusion: 6, geoTap: 2 } },
};

// Difficulty scales rival income, how soon rivals start probing borders, and the size of alien raids.
export const DIFFICULTIES = {
  relaxed: { name: 'Relaxed', income: 0.75, settlementGrace: 780, raids: 0.6, description: 'Slower rivals and smaller alien raids.' },
  standard: { name: 'Standard', income: 1, settlementGrace: 480, raids: 1, description: 'Rivals play by the same rules as you.' },
  hard: { name: 'Hard', income: 1.35, settlementGrace: 360, raids: 1.5, description: 'Rivals earn 35% more and raids are larger.' },
};

export const COMMAND_TIERS = {
  1: { health: 520, capacity: 10, vision: 12 },
  2: { health: 720, capacity: 15, vision: 15, time: 35, cost: { metal: 100, biomass: 45, energy: 60 } },
  3: { health: 1000, capacity: 20, vision: 18, time: 55, cost: { metal: 180, biomass: 80, energy: 120 } },
};

export const ORBITAL_SURVEY = {
  cost: { metal: 90, energy: 100, crystal: 40, vent: 30 },
  time: 24,
  vision: 29,
};

export const RESEARCH = {
  optics: { name: 'Crystal Array Optics', tier: 2, time: 30, cost: { metal: 65, energy: 45, crystal: 30 },
    description: '+30% vision for Scouts, Pathfinders, Survey Drones, and Survey Relays.' },
  recovery: { name: 'Geothermal Heat Recovery', tier: 2, time: 32, cost: { metal: 55, biomass: 45, vent: 35 },
    description: 'Each working Geothermal Tap also generates 45 energy per minute.' },
  ballistics: { name: 'Hardened Munitions', tier: 2, time: 38, cost: { metal: 90, energy: 60 }, damage: 0.15,
    description: '+15% weapon damage for every military unit.' },
  plating: { name: 'Composite Plating', tier: 2, time: 38, cost: { metal: 80, biomass: 60 }, armor: 0.12,
    description: 'Military units take 12% less damage.' },
  fieldRepair: { name: 'Nanofabric Field Repair', tier: 2, time: 34, cost: { biomass: 60, energy: 55, crystal: 15 },
    description: 'Units repair themselves after 8 seconds out of combat.' },
  ballistics2: { name: 'Crystal-Core Munitions', tier: 3, requires: 'ballistics', time: 55, cost: { metal: 150, crystal: 60, vent: 30 }, damage: 0.2,
    description: 'A further +20% weapon damage for every military unit.' },
  plating2: { name: 'Reactive Plating', tier: 3, requires: 'plating', time: 55, cost: { metal: 140, crystal: 45, vent: 45 }, armor: 0.15,
    description: 'Military units take a further 15% less damage.' },
  network: { name: 'Orbital Survey Network', tier: 3, time: 42, cost: { energy: 120, crystal: 60, vent: 55 },
    description: 'Expands every Survey Satellite from 29 to 40 world units of vision.' },
};
// Veterancy: destroying enemies earns experience equal to their full health.
export const RANKS = [
  { name: 'Regular', experience: 0, damage: 1, armor: 1 },
  { name: 'Veteran', experience: 220, damage: 1.12, armor: 0.92 },
  { name: 'Elite', experience: 600, damage: 1.25, armor: 0.84 },
  { name: 'Heroic', experience: 1300, damage: 1.4, armor: 0.75 },
];
const HEROIC_RANK = RANKS.length - 1;
const GUARD_LEASH = 9;
const AIR_LEASH = 18;
const ALARM_LEASH = 14;
const SCAN_INTERVAL = 0.3;
const FIELD_REPAIR_DELAY = 8;
const FIELD_REPAIR_RATE = 0.022;
const AIRFIELD_SERVICE = { radius: 8, delay: 2, rate: 0.05 };
const HISTORY_INTERVAL = 15;
export const ACCORD_HOLD_TIME = 120;
// Frontier Relays pay whoever holds them, so there is a reason to leave home and to fight over the middle of the map.
export const RELAY_INCOME = { metal: 0.45, energy: 0.45 };
const RELAY_RAID = { radius: 6, time: 8 };
const OPTICS_TYPES = new Set(['scout', 'pathfinder', 'drone', 'relay']);

export const BUILDINGS = {
  command: { name: 'Colonial Command Center', trains: ['rover', 'scout', 'infantry'], combat: { damage: 10, range: 10, cooldown: 1, air: true } },
  mine: { name: 'Mine', tier: 1, key: '1', shortcut: 'm', cost: { metal: 45, biomass: 15 }, time: 27, deposit: 'metal', produces: 'metal', output: 1.28, description: 'Extracts metal from deposits.' },
  solar: { name: 'Solar Array', tier: 1, key: '2', shortcut: 's', cost: { metal: 30, biomass: 10 }, time: 19, produces: 'energy', output: 1.65, description: 'Generates energy. Desert sites yield more.' },
  habitat: { name: 'Habitat', tier: 1, key: '3', shortcut: 'h', cost: { metal: 35, biomass: 30 }, time: 32, produces: 'energy', output: -0.12, description: 'Houses 5 additional colonists.' },
  farm: { name: 'Farm', tier: 1, key: '4', shortcut: 'f', cost: { metal: 25, biomass: 20 }, time: 24, produces: 'food', output: 0.72, description: 'Produces food. Fertile plains yield more.' },
  bio: { name: 'Biomass Yard', tier: 1, key: '5', shortcut: 'b', cost: { metal: 25, energy: 15 }, time: 22, deposit: 'biomass', produces: 'biomass', output: 0.88, description: 'Place on a Biomass Grove. The crew clears any trees in the way, then builds a yard that produces biomass.' },
  wall: { name: 'Fortified Wall', tier: 1, key: '6', shortcut: 'l', cost: { metal: 8 }, time: 7, health: 640, vision: 0,
    description: 'Blocks units and weapon fire. Enemy walls require an explicit attack order.' },
  factory: { name: 'Combat Factory', tier: 2, shortcut: 'c', cost: { metal: 90, biomass: 45 }, time: 36, health: 160, trainingSpeed: 1.25, trains: ['infantry', 'skirmisher', 'sentinel', 'pathfinder'], description: 'Trains Infantry, Skirmishers, Sentinels, and Pathfinders.' },
  relay: { name: 'Survey Relay', tier: 2, shortcut: 'r', cost: { metal: 60, energy: 40 }, time: 24, vision: 26, description: 'Reveals terrain and contacts across a wide area.' },
  hydro: { name: 'Hydroponics', tier: 2, shortcut: 'g', cost: { metal: 85, biomass: 50 }, time: 33, produces: 'food', output: 1.7, description: 'Produces more food than a Farm.' },
  tower: { name: 'Defense Tower', tier: 2, shortcut: 'w', cost: { metal: 65, energy: 35 }, time: 27, health: 145, vision: 7, combat: { damage: 12, range: 11, cooldown: 0.95 }, description: 'Automatically fires at nearby hostiles on land and water. Cannot hit aircraft.' },
  crystalTap: { name: 'Crystal Extractor', tier: 2, shortcut: 'x', cost: { metal: 75, energy: 45 }, time: 31, deposit: 'crystal', produces: 'crystal', output: 1.15, description: 'Place on a crystal formation to extract crystal.' },
  geoTap: { name: 'Geothermal Tap', tier: 2, shortcut: 'v', cost: { metal: 70, biomass: 35 }, time: 30, deposit: 'vent', produces: 'vent', output: 1.35, description: 'Place on a geothermal vent to collect geothermal charge.' },
  reclaimer: { name: 'Resource Reclaimer', tier: 2, shortcut: 'p', cost: { food: 30, energy: 65 }, time: 32, health: 150,
    description: 'Turns biomass into metal or surplus food into biomass. Both recipes consume energy.',
    conversion: { metal: { inputs: { biomass: 72, energy: 48 }, output: 36 },
      biomass: { inputs: { food: 78, energy: 36 }, output: 36 } } },
  foundry: { name: 'Heavy Foundry', tier: 3, shortcut: 'd', cost: { metal: 155, biomass: 70, crystal: 35 }, time: 48, health: 210, trains: ['vanguard', 'siege'], description: 'Trains Vanguards and Siege Crawlers.' },
  airfield: { name: 'Airfield', tier: 2, shortcut: 'i', cost: { metal: 100, biomass: 40, energy: 60 }, time: 38, health: 190, vision: 12,
    trains: ['drone', 'interceptor', 'gunship', 'bomber'], description: 'Launches Survey Drones, Interceptors, Gunships, and Strike Bombers. Damaged aircraft that wait beside it are repaired.' },
  flak: { name: 'Flak Turret', tier: 2, shortcut: 'k', cost: { metal: 55, energy: 30 }, time: 22, health: 135, vision: 10,
    combat: { damage: 16, range: 14, cooldown: 0.5, splash: 1.6, air: 'only' }, description: 'Shoots down aircraft at long range. Cannot fire at anything on the ground.' },
  shipyard: { name: 'Shipyard', tier: 2, shortcut: 'j', cost: { metal: 105, biomass: 45, energy: 40 }, time: 38, health: 245, vision: 11,
    trains: ['cutter', 'transport', 'gunboat', 'frigate'], description: 'Rovers build this floating yard in open water within your territory. Launches Cutters, Transports, Gunboats, and Frigates.' },
  citadel: { name: 'Frontier Citadel', tier: 3, shortcut: 'q', cost: { metal: 1800, biomass: 720, energy: 450, crystal: 240, vent: 160 }, time: 230, health: 4200, vision: 43,
    description: 'Grades its own 56 × 48 site, including ridges and forests. Can build in any territory. Existing buildings are kept or moved clear of the walls. Infantry can use the wall walk.' },
  fusion: { name: 'Fusion Plant', tier: 3, shortcut: 'e', cost: { metal: 140, biomass: 70, vent: 45 }, time: 44, produces: 'energy', output: 4.2, description: 'Generates large amounts of energy. Volcanic sites yield more.' },
  bastion: { name: 'Defense Bastion', tier: 3, shortcut: 't', cost: { metal: 125, crystal: 20, vent: 20 }, time: 38, health: 240, vision: 9, combat: { damage: 19, range: 14, cooldown: 0.8 }, description: 'Automatically engages nearby hostiles on land and water. Cannot hit aircraft.' },
  uplink: { name: 'Orbital Uplink', tier: 3, shortcut: 'u', cost: { metal: 165, biomass: 60, crystal: 35, vent: 35 }, time: 46, health: 185, vision: 12, description: 'Launches a Survey Satellite for permanent vision over a chosen area.' },
  synthesizer: { name: 'Matter Synthesizer', tier: 3, shortcut: 'y', cost: { energy: 100, crystal: 35, vent: 25 }, time: 45, health: 185,
    description: 'Uses large amounts of energy to synthesize metal or biomass without a deposit.',
    conversion: { metal: { inputs: { energy: 240 }, output: 72 },
      biomass: { inputs: { energy: 180 }, output: 84 } } },
};

export const UNITS = {
  rover: { name: 'Construction Rover', label: 'Rover', speed: 3.1, swimSpeed: 2.2, vision: 6.5, health: 90, time: 18, cost: { metal: 25, energy: 12 },
    role: 'Crosses water and builds, repairs, gathers resources, and captures relays.' },
  scout: { name: 'Scout', label: 'Scout', speed: 5.2, vision: 10, health: 65, time: 19, cost: { metal: 28, energy: 16 },
    role: 'Fast early reconnaissance for finding resources and routes.' },
  infantry: { name: 'Infantry', label: 'Infantry', speed: 3.6, vision: 6, health: 85, time: 16, cost: { metal: 18, food: 12 },
    role: 'Low-cost defenders and rover escorts. Their rifles can also reach aircraft, but do little damage to them.',
    combat: { damage: 11, range: 3.7, cooldown: 0.85, air: true, versus: { air: 0.6 } } },
  skirmisher: { name: 'Skirmisher', label: 'Skirmisher', model: 'rover', scale: 1.15, speed: 4.4, vision: 9, health: 140, time: 21, cost: { metal: 42, energy: 22 },
    role: 'Fast gun vehicle. Runs down Infantry and Siege Crawlers; avoid Vanguards.',
    combat: { damage: 15, range: 5.6, cooldown: 0.75, shell: 0.24, versus: { infantry: 1.5, siege: 1.7 } } },
  sentinel: { name: 'Sentinel', label: 'Sentinel', model: 'infantry', scale: 1.3, speed: 3.0, vision: 8, health: 175, time: 22, cost: { metal: 38, food: 24 },
    role: 'Armored infantry with guided launchers. The answer to Vanguards and aircraft; keep them clear of Siege Crawlers.',
    combat: { damage: 18, range: 4.4, cooldown: 0.95, air: true, versus: { vanguard: 1.95, air: 1.4 } } },
  pathfinder: { name: 'Pathfinder', label: 'Pathfinder', model: 'scout', scale: 1.2, speed: 6.4, vision: 14, health: 95, time: 20, cost: { metal: 34, energy: 30 },
    role: 'Faster scout with a wider view for screening an advance.' },
  vanguard: { name: 'Vanguard', label: 'Vanguard', model: 'rover', scale: 1.55, speed: 3.0, vision: 11, health: 340, time: 32, cost: { metal: 88, energy: 42 },
    role: 'Heavy frontline tank that rolls over Infantry and light vehicles. Sentinels can pierce its armor.',
    combat: { damage: 44, range: 7.2, cooldown: 1.1, shell: 0.32 } },
  siege: { name: 'Siege Crawler', label: 'Siege Crawler', model: 'rover', scale: 1.7, speed: 2.25, vision: 12, health: 225, time: 34, cost: { metal: 95, energy: 58 },
    role: 'Long-range siege gun that breaks structures and massed foot troops. Needs an escort against vehicles.',
    combat: { damage: 64, range: 10.5, cooldown: 2, shell: 0.45, splash: 1.7, siege: true, versus: { units: 0.6 } } },
  // Aircraft fly over terrain, water and walls. They are fragile: only weapons marked `air` reach them, but those bring them down fast.
  drone: { name: 'Survey Drone', label: 'Survey Drone', air: true, radius: 0.5, speed: 8, vision: 19, health: 60, time: 20, cost: { metal: 44, energy: 40 },
    role: 'Unarmed flying scout with the widest vision of any mobile unit.' },
  interceptor: { name: 'Interceptor', label: 'Interceptor', air: true, strafe: 7, turnRate: 2.7, radius: 0.72, speed: 9.5, vision: 13, health: 75, time: 21, cost: { metal: 48, energy: 42 },
    role: 'Fast fighter that clears the sky of other aircraft. Cannot attack anything on the ground.',
    combat: { damage: 20, range: 5.6, cooldown: 0.42, air: 'only' } },
  gunship: { name: 'Gunship', label: 'Gunship', air: true, radius: 0.8, speed: 5.6, vision: 10, health: 125, time: 27, cost: { metal: 76, energy: 58 },
    role: 'Hovers over workers, siege guns, and stray troops that cannot shoot back. Weak against armor and structures.',
    combat: { damage: 13, range: 4.2, cooldown: 0.5, versus: { vanguard: 0.6, frigate: 0.6 } } },
  bomber: { name: 'Strike Bomber', label: 'Bomber', air: true, strafe: 13, turnRate: 1.9, radius: 0.95, speed: 6.4, vision: 9, health: 95, time: 33, cost: { metal: 92, energy: 70, crystal: 15 },
    role: 'Wrecks undefended structures and ships in bombing runs. Flak and Interceptors make short work of it.',
    combat: { damage: 72, range: 1.7, cooldown: 3.8, shell: 0.42, splash: 1.8, siege: true, versus: { units: 0.65, frigate: 1, transport: 1, gunboat: 0.8, command: 0.6 } } },
  cutter: { name: 'Survey Cutter', label: 'Cutter', naval: true, radius: 0.69, speed: 5.8, vision: 16, health: 105,
    time: 20, cost: { metal: 44, energy: 27 }, role: 'Fast reconnaissance boat for charting coastlines and screening the fleet.' },
  transport: { name: 'Troop Transport', label: 'Transport', naval: true, radius: 1.2, speed: 4, vision: 11, health: 290, hold: 12,
    time: 28, cost: { metal: 74, energy: 40 }, role: 'Unarmed landing ship that carries ground units across water. Everyone aboard is lost if it sinks.' },
  gunboat: { name: 'Patrol Gunboat', label: 'Gunboat', naval: true, radius: 1.0, speed: 4.5, vision: 11, health: 205,
    time: 27, cost: { metal: 68, energy: 38 }, role: 'Escorts rovers, intercepts enemies in coastal waters, and covers the fleet against aircraft.',
    combat: { damage: 24, range: 7.4, cooldown: 0.95, shell: 0.29, air: true, versus: { air: 0.7 } } },
  frigate: { name: 'Bombardment Frigate', label: 'Frigate', naval: true, radius: 1.36, speed: 3.25, vision: 13, health: 345,
    time: 38, cost: { metal: 117, energy: 60, crystal: 25 }, role: 'Engages ships and coastal structures at long range.',
    combat: { damage: 54, range: 11.2, cooldown: 1.65, shell: 0.4, splash: 1.5, siege: true } },
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const distanceSquared = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
export const distance = (a, b) => Math.sqrt(distanceSquared(a, b));

export function createWorld(seed, factions, water) {
  return createPlanet(seed, Object.keys(BIOMES), factions, water);
}

function createColony(world, definition) {
  const { home, id: country, name = country, controller = 'ai', personality = 'balanced', conquestTarget } = definition;
  const state = {
    world, home, country, name, controller, conquestTarget,
    personality: { ...PERSONALITIES.balanced, ...(typeof personality === 'string' ? PERSONALITIES[personality] : personality) },
    time: 0, lastAttackedAt: -Infinity, lastAttackSource: null,
    resources: { metal: controller === 'human' ? 165 : 65, biomass: 38, food: 52, energy: 40, crystal: 0, vent: 0, ...definition.resources },
    units: [], buildings: [], queue: [], satellites: [], research: new Set(), researchProject: null,
    messages: [], nextId: 1,
    population: 10, gathered: { metal: 0, biomass: 0 }, recruited: 0, contacts: 0,
    stats: { kills: 0, razed: 0, losses: 0, structuresLost: 0, trained: 0 }, history: [],
    knownFactions: new Set(), surveyedFactions: new Map(), sightings: new Set(), nextDecision: 1, lastAction: 'Landing at Command',
  };
  const command = { id: 0, factionId: country, type: 'command', ...home, biome: world.sample(home.x, home.z), tier: 1,
    progress: 1, rallyPoints: [], repeatProduction: false, repeatBacklog: [] };
  command.health = maxBuildingHealth(command);
  state.buildings.push(command);
  const starters = [
    ['rover', -3.4, 2.2], ['rover', -1.5, 3.75], ['rover', 0.5, 4.0],
    ['scout', 3.65, 0.6], ['infantry', 2.0, 3.5], ['infantry', 3.45, 2.8],
  ];
  for (const [type, x, z] of starters) addUnit(state, type, home.x + x, home.z + z);
  return state;
}

export function createGame(seed, options = {}) {
  const custom = options.factions;
  if (custom && (!custom.length || new Set(custom.map(({ id }) => id)).size !== custom.length
    || custom.some(({ id, home }) => typeof id !== 'string' || !id || !Number.isFinite(home?.x) || !Number.isFinite(home?.z)))) {
    throw new Error('Configure unique faction IDs and valid home coordinates.');
  }
  const world = createWorld(seed, custom, options.water);
  const definitions = world.startingFactions;
  const focal = definitions.find(({ id }) => id === options.localFaction)
    ?? definitions.find(({ controller }) => controller === 'human') ?? definitions[0];
  world.localFaction = focal.id;
  world.difficulty = DIFFICULTIES[options.difficulty] ?? DIFFICULTIES.standard;
  world.defeatedFactions = new Set();
  world.home = focal.home;
  world.territories = options.territories ?? (custom ? null : definitions.map(({ id, sector }) => ({ ...world.sectors[sector], faction: id })));
  if (custom && !world.territories) world.factionHomes = new Map(definitions.map(({ id, home }) => [id, home]));
  if (world.territories?.some(({ faction }) => !definitions.some(({ id }) => id === faction))) {
    throw new Error('A territory references an unknown faction.');
  }
  world.territoryMap = createTerritoryMap(world);
  world.navigation = new Navigation({ minX: MAP_MIN_X, maxX: MAP_MAX_X, minZ: MAP_MIN_Z, maxZ: MAP_MAX_Z },
    world.ridges, world.hasWater ? world.isWater : null);
  world.citadels = new Set();
  world.earthworks = [];
  const naturalElevation = world.elevation;
  world.elevation = (x, z) => {
    const height = naturalElevation(x, z);
    return world.earthworks.length && !world.isWater(x, z) ? gradedCitadelHeight(height, x, z, world.earthworks) : height;
  };
  const biomes = Object.keys(BIOMES);
  world.gatherables = options.gatherables ?? generateGatherables(world, biomes.indexOf('forest'), biomes.length);
  world.harvestedGatherables = [];
  world.unitRemains = [];
  world.shells = [];
  for (const node of world.gatherables) {
    if (node.kind === 'tree' && node.surface > 0) {
      world.navigation.addStructure(node, { a: node, b: node, kind: 'tree', radius: node.radius, entity: node });
    }
  }
  const hostiles = world.wildlife;
  for (const hive of hostiles.filter(({ kind }) => kind === 'hive')) {
    world.navigation.addStructure(hive, { a: hive, b: hive, kind: 'hive', radius: HIVE_RADIUS, entity: hive });
  }
  const factions = new Map(definitions.map((definition) => [definition.id, createColony(world, definition)]));
  for (const colony of factions.values()) {
    Object.assign(colony, { factions, hostiles });
    world.navigation.addStructure(colony.buildings[0], buildingFootprint(colony.buildings[0]));
    if (colony.controller === 'ai') {
      colony.supplySites = world.deposits.filter((site) => site.surface !== undefined && territoryOwner(world, site) === colony.country);
    }
  }
  const diplomacy = new Diplomacy(factions, {
    log, strength: militaryStrength, fieldStrength, value: tradeValue, territorialValue, resources: Object.keys(RESOURCES),
    resourceName: (type) => RESOURCES[type].name.toLowerCase(),
    commandIntegrity: (id) => { const command = factions.get(id).buildings[0]; return command ? command.health / maxBuildingHealth(command) : 0; },
    contact: (a, b) => {
      factions.get(a).knownFactions.add(b);
      factions.get(b).knownFactions.add(a);
    },
    intruders: (a, b) => intrudingUnits(factions.get(a), b),
    withdraw: (a, b) => withdrawForces(factions.get(a), b),
    expedition: (a, b) => expeditionUnderway(factions.get(a), b),
    stopAttacks: (a, b) => {
      cancelAttacks(factions.get(a), b);
      cancelAttacks(factions.get(b), a);
    },
  }, { settlementGrace: world.difficulty.settlementGrace, ambition: world.difficulty.income, ...options.diplomacy });
  for (const colony of factions.values()) colony.diplomacy = diplomacy;
  const state = factions.get(focal.id);
  log(state, 'Command Center operational. Landing zone secured.');
  if (options.testTier3) {
    const command = state.buildings[0];
    command.tier = 3;
    command.health = maxBuildingHealth(command);
    for (const resource of Object.keys(RESOURCES)) state.resources[resource] = 10_000;
    log(state, 'Tier 3 test mode. Your colony starts with 10,000 of each resource.');
  }
  return state;
}

// Room each ground unit takes up in a transport's hold: foot soldiers and scouts one berth, vehicles more.
const BERTHS = { rover: 2, skirmisher: 2, vanguard: 3, siege: 3 };
export const berths = (type) => UNITS[type].naval || UNITS[type].air ? Infinity : BERTHS[type] ?? 1;
export const freeBerths = (ship) => (UNITS[ship.type].hold ?? 0) - (ship.cargo ?? []).reduce((sum, unit) => sum + berths(unit.type), 0);
// Units riding in transports are off the map, but they still belong to the colony.
export const carriedUnits = (state) => state.units.flatMap((unit) => unit.cargo ?? []);

export function addUnit(state, type, x, z) {
  const unit = { id: state.nextId++, factionId: state.country, type, x, z, heading: 0, health: UNITS[type].health,
    territory: state.country, order: null, queuedOrders: [], work: null, cooldown: 0, experience: 0, rank: 0, kills: 0 };
  if (UNITS[type].hold) unit.cargo = [];
  state.units.push(unit);
  return unit;
}

export function setUnitOrder(unit, order, append = false) {
  if (!append) unit.queuedOrders.length = 0;
  if (append && unit.order) unit.queuedOrders.push(order);
  else {
    unit.order = order;
    unit.work = null;
    unit.route = null;
  }
}

export function finishUnitOrder(unit) {
  unit.order = unit.queuedOrders.shift() || null;
  unit.work = null;
  unit.route = null;
}

export function orderHarvestPatrol(state, units, area, append = false, firstTarget = null) {
  const workers = units.filter((unit) => unit.type === 'rover' && unit.health > 0 && state.units.includes(unit));
  if (!workers.length) return 'Select a construction rover to patrol.';
  const { minX, maxX, minZ, maxZ } = area;
  if (![minX, maxX, minZ, maxZ].every(Number.isFinite) || minX >= maxX || minZ >= maxZ) return 'Choose a patrol area.';
  const corners = area.corners ?? [{ x: minX, z: minZ }, { x: maxX, z: minZ }, { x: maxX, z: maxZ }, { x: minX, z: maxZ }];
  const lead = firstTarget && workers.reduce((closest, worker) =>
    distance(worker, firstTarget) < distance(closest, firstTarget) ? worker : closest);
  for (const [index, worker] of workers.entries()) {
    setUnitOrder(worker, { kind: 'harvestPatrol', area, corners, corner: index % corners.length,
      target: worker === lead ? firstTarget : null, searchAt: 0, walkAt: 0, blocked: new Map() }, append);
  }
  return null;
}

export function setRallyPoint(building, point, append = false) {
  if (!append) building.rallyPoints.length = 0;
  building.rallyPoints.push({ x: point.x, z: point.z });
}

function visionRadius(entity) {
  return entity.vision ?? UNITS[entity.type]?.vision ?? (entity.type === 'command'
    ? COMMAND_TIERS[entity.tier ?? 1].vision : BUILDINGS[entity.type]?.vision ?? 5);
}

export function sightSources(state) {
  const sources = [...state.units, ...state.buildings.filter((building) => building.progress === 1 && building.health > 0 && building.type !== 'wall')];
  if (state.research.has('optics')) {
    for (const [index, source] of sources.entries()) {
      if (OPTICS_TYPES.has(source.type)) sources[index] = { x: source.x, z: source.z, vision: visionRadius(source) * 1.3 };
    }
  }
  sources.push(...state.world.outposts.filter((site) => site.relay && site.owner === state.country));
  sources.push(...state.satellites);
  for (const [id, until] of state.surveyedFactions) {
    if (until <= state.time) continue;
    const faction = state.factions.get(id);
    sources.push({ ...faction.home, vision: CONTACT_SURVEY_RADIUS });
    for (const site of [...faction.buildings, ...faction.units]) {
      if (distance(site, faction.home) > CONTACT_SURVEY_RADIUS - 4) sources.push({ ...site, vision: 5 });
    }
  }
  return sources;
}

export function inSight(point, sources) {
  if (point.citadel) return sources.some((source) => point.citadel.border.some(({ a, b }) =>
    pointSegmentDistance(source, a, b) <= visionRadius(source)) || distance(source, point) <= visionRadius(source));
  return sources.some((source) => distanceSquared(point, source) <= visionRadius(source) ** 2);
}

export function createFog() {
  const size = FOG_WIDTH * FOG_DEPTH;
  return { shade: new Uint8Array(size), explored: new Uint8Array(size), visibility: new Uint8Array(size) };
}

// Fog darkness for each visibility level: unexplored ground first, then explored.
const FOG_SHADES = Uint8Array.from({ length: 512 }, (_, index) => Math.round((index < 256 ? 120 : 71) * (1 - index % 256 / 255)));

export function updateFog(fog, sources) {
  const { shade, explored, visibility } = fog;
  const feather = 2;
  visibility.fill(0);
  for (const source of sources) {
    const radius = visionRadius(source);
    const reach = radius + feather;
    const centerX = source.x - MAP_MIN_X - 0.5;
    const centerZ = source.z - MAP_MIN_Z - 0.5;
    const left = Math.max(0, Math.floor(centerX - reach));
    const right = Math.min(FOG_WIDTH - 1, Math.ceil(centerX + reach));
    const top = Math.max(0, Math.floor(centerZ - reach));
    const bottom = Math.min(FOG_DEPTH - 1, Math.ceil(centerZ + reach));
    for (let z = top; z <= bottom; z++) {
      const dzSquared = (z - centerZ) ** 2;
      for (let x = left; x <= right; x++) {
        const index = z * FOG_WIDTH + x;
        const gap = Math.sqrt((x - centerX) ** 2 + dzSquared);
        const light = clamp((reach - gap) / (2 * feather), 0, 1);
        if (gap <= radius) explored[index] = 1;
        visibility[index] = Math.max(visibility[index], Math.round(255 * light * light * (3 - 2 * light)));
      }
    }
  }
  for (let index = 0; index < shade.length; index++) {
    shade[index] = FOG_SHADES[(explored[index] ? 256 : 0) + visibility[index]];
  }
}

export function log(state, message) {
  state.messages.push({ time: state.time, message });
  if (state.messages.length > 30) state.messages.shift();
}

export function canAfford(state, cost) {
  return Object.entries(cost).every(([resource, value]) => state.resources[resource] >= value);
}

function spend(state, cost) {
  for (const [resource, amount] of Object.entries(cost)) state.resources[resource] -= amount;
}

export function capacity(state) {
  return COMMAND_TIERS[state.buildings[0].tier ?? 1].capacity
    + state.buildings.filter((building) => building.type === 'habitat' && building.progress === 1).length * 5;
}

export function maxBuildingHealth(building) {
  const base = building.type === 'command' ? COMMAND_TIERS[building.tier ?? 1].health : BUILDINGS[building.type].health ?? 100;
  return Math.round(base * (BIOMES[building.biome]?.durability ?? 1));
}

function siteOutput(type, biome) {
  return BIOMES[biome]?.output?.[type] ?? BUILDINGS[type].output ?? 0;
}

export function preferredConstructionBiome(type) {
  const biomes = Object.keys(BIOMES);
  const output = biomes.map((biome) => siteOutput(type, biome));
  const highest = Math.max(...output);
  if (highest > Math.min(...output)) return biomes[output.indexOf(highest)];
  return BUILDINGS[type].combat ? 'mountain' : 'crystal';
}

function buildingOutput(state, building) {
  return siteOutput(building.type, building.biome ?? state.world.sample(building.x, building.z));
}

export function productionDetails(state, seconds = 1) {
  // A colony with no rovers or no working mine can stall for good; Command salvages a trickle of metal so it can recover.
  const stranded = !state.units.some((unit) => unit.type === 'rover' && unit.health > 0)
    || (state.controller === 'ai' && state.resources.metal < 50
      && !state.buildings.some((building) => building.type === 'mine' && building.progress === 1 && building.health > 0));
  const salvage = state.buildings[0]?.health > 0 && stranded ? 0.25 : 0;
  const rates = { metal: salvage, biomass: 0, food: 0.15 - state.population * 0.033, energy: 0.48, crystal: 0, vent: 0 };
  for (const relay of state.world.outposts) {
    if (relay.owner !== state.country) continue;
    for (const [resource, amount] of Object.entries(RELAY_INCOME)) rates[resource] += amount;
  }
  const active = [];
  const shields = [];
  for (const building of state.buildings) {
    if (building.progress < 1 || building.health <= 0) continue;
    const { produces, deposit, conversion } = BUILDINGS[building.type];
    if (produces && (!deposit || building.deposit?.amount > 0)) {
      const output = buildingOutput(state, building);
      rates[produces] += deposit ? Math.min(output, building.deposit.amount / seconds) : output;
    }
    if (state.research.has('recovery') && building.type === 'geoTap' && building.deposit?.amount > 0) rates.energy += 0.75;
    if (conversion && Object.hasOwn(conversion, building.recipe)) active.push(building);
    if (building.shield) shields.push(building);
  }
  const poweredShields = new Set();
  for (const building of shields) {
    const { powerDraw } = CITADEL_SHIELD;
    const available = state.resources.energy + rates.energy * seconds;
    // Keep a small startup reserve after a brownout to avoid flickering on each trickle of income.
    const restart = !building.shield.powered && rates.energy < powerDraw ? powerDraw * 5 : 0;
    if (available + 1e-8 < Math.max(restart, powerDraw * seconds)) continue;
    rates.energy -= powerDraw;
    poweredShields.add(building);
  }
  const conversions = new Map();
  if (!active.length) return { rates, conversions, poweredShields };
  const budget = Object.fromEntries(Object.entries(rates).map(([resource, rate]) =>
    [resource, Math.max(0, state.resources[resource] / seconds + rate)]));
  for (const building of active) {
    const { inputs, output } = BUILDINGS[building.type].conversion[building.recipe];
    let fraction = 1;
    let limitingResource;
    for (const [resource, perMinute] of Object.entries(inputs)) {
      const available = budget[resource] * 60 / perMinute;
      if (available >= fraction) continue;
      fraction = available;
      limitingResource = resource;
    }
    // Only ordinary production and existing stocks can fund recipes in this step.
    for (const [resource, perMinute] of Object.entries(inputs)) {
      const use = perMinute * fraction / 60;
      budget[resource] = Math.max(0, budget[resource] - use);
      rates[resource] -= use;
    }
    const produced = output * fraction;
    rates[building.recipe] += produced / 60;
    conversions.set(building, { produced, limitingResource });
  }
  return { rates, conversions, poweredShields };
}

export function production(state) {
  return productionDetails(state).rates;
}

export function setConverterRecipe(state, building, recipe) {
  const recipes = BUILDINGS[building?.type]?.conversion;
  if (!recipes || !state.buildings.includes(building)) return 'Select a resource converter.';
  if (recipe !== 'off' && !Object.hasOwn(recipes, recipe)) return 'Choose an available conversion recipe.';
  building.recipe = recipe;
  return null;
}

function canBuildAt(state, point) {
  const owner = territoryOwner(state.world, point);
  return owner === state.country || (owner !== null && state.diplomacy.canAttack(state.country, owner))
    || citadelAt(state.world, point)?.factionId === state.country;
}

export function hasConstructionAccess(state, site) {
  return Boolean(site.citadel) || (canBuildAt(state, site) && (!site.wall || (canBuildAt(state, site.wall.a) && canBuildAt(state, site.wall.b))));
}

function constructionDeposits(state, resource) {
  return state.world.deposits.filter((deposit) => deposit.type === resource && deposit.amount > 0 && canBuildAt(state, deposit));
}

const buildingRadii = { command: 3.05, factory: 2.05, foundry: 2.1, tower: 1.15, bastion: 1.6, mine: 1.3,
  farm: 1.6, solar: 1.65, hydro: 1.7, uplink: 1.7, reclaimer: 1.55, synthesizer: 1.65, shipyard: 3.1, airfield: 2.7, flak: 1.15 };
const wallRadius = 0.46;
const siteClearance = 0.06;
// Buildings must sit at least a rover's width apart, so a gap that looks open can always be driven through.
export const BUILDING_LANE = 0.8;
const ROVER_SQUEEZE_CLEARANCE = 0.14;
const SHORE_ROUTE_MARGIN = 0.32;

export function isBlueprint(building) {
  return building.progress === 0 && building.paidProgress === 0;
}

export function unitClearance(type) {
  if (UNITS[type].radius) return UNITS[type].radius;
  if (type === 'rover') return 0.38;
  const chassis = UNITS[type].model ?? type;
  return (chassis === 'rover' ? 0.59 : chassis === 'scout' ? 0.49 : 0.32) * (UNITS[type].scale ?? 1);
}

export function canTravelAt(world, type, point) {
  const unit = UNITS[type];
  return Boolean(unit?.swimSpeed || unit?.air) || world.isWater(point.x, point.z) === Boolean(unit?.naval);
}

export function unitHitRadius(type) {
  return unitClearance(type) * 0.65;
}

function nearbyUnits(state, point, range, mover) {
  const units = [];
  for (const faction of state.factions.values()) {
    for (const unit of faction.units) {
      if (unit !== mover && unit.health > 0 && Math.abs(unit.x - point.x) <= range && Math.abs(unit.z - point.z) <= range
        && isAir(unit) === isAir(mover) && onCitadelWall(unit) === onCitadelWall(mover)) units.push(unit);
    }
  }
  return units;
}

function unitInPath(units, from, to, radius) {
  for (const other of units) {
    const clearance = radius + unitHitRadius(other.type);
    if (other.x < Math.min(from.x, to.x) - clearance || other.x > Math.max(from.x, to.x) + clearance
      || other.z < Math.min(from.z, to.z) - clearance || other.z > Math.max(from.z, to.z) + clearance) continue;
    const closest = pointSegmentDistance(other, from, to);
    if (closest >= clearance - 0.0001) continue;
    const start = distance(from, other);
    // Units that already overlap can move apart without getting locked together.
    if (start < clearance && closest >= start - 0.0001 && distance(to, other) > start + 0.0001) continue;
    return other;
  }
  return null;
}

export function buildingFootprint(building) {
  const { type, wall } = building;
  if (type === 'wall' && wall) return { ...wall, radius: wallRadius, kind: 'wall', entity: building };
  return { a: building, b: building, radius: buildingRadii[type] ?? 1.45, kind: 'building', entity: building };
}

function buildingFootprints(building) {
  return building.citadel?.occupied ?? [buildingFootprint(building)];
}

function shapesOverlap(shape, other, clearance = siteClearance) {
  return segmentGap(shape.a, shape.b, other.a, other.b) < shape.radius + other.radius + clearance - 1e-7;
}

function dryFootprint(world, { a, b, radius }) {
  const steps = Math.max(1, Math.ceil(distance(a, b)));
  for (let index = 0; index <= steps; index++) {
    const t = index / steps;
    if (world.shoreDistance(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) < radius + 0.15) return false;
  }
  return true;
}

function citadelSite(state, site) {
  const { world } = state;
  site.citadel = citadelLayout(site);
  const bounds = world.navigation.bounds;
  if (site.x - CITADEL_WIDTH / 2 < bounds.minX || site.x + CITADEL_WIDTH / 2 > bounds.maxX
    || site.z - CITADEL_DEPTH / 2 < bounds.minZ || site.z + CITADEL_RAMP_END > bounds.maxZ) {
    return { ...site, error: 'Fit the entire Citadel and its gate ramp on the map.' };
  }
  for (let z = -CITADEL_DEPTH / 2; z <= CITADEL_RAMP_END; z += 2) {
    for (let x = -CITADEL_WIDTH / 2; x <= CITADEL_WIDTH / 2; x += 2) {
      if (citadelGroundDepth(site.x + x, site.z + z, site.citadel) >= -1
        && world.shoreDistance(site.x + x, site.z + z) < 1.5) {
        return { ...site, error: 'Fit the entire Citadel and its gate ramp on dry land.' };
      }
    }
  }
  for (const faction of state.factions.values()) {
    if (faction.buildings.some((building) => building.citadel && citadelsOverlap(site, building))) {
      return { ...site, error: 'This site overlaps another Frontier Citadel or its gate approach.' };
    }
  }
  return site;
}

function wallSegment(a, b) {
  return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, wall: { a, b } };
}

function nearestWallEnd(state, point, radius, start) {
  let joint = null;
  for (const { wall } of state.buildings) {
    if (!wall) continue;
    for (const [end, other] of [[wall.a, wall.b], [wall.b, wall.a]]) {
      const gap = distance(point, end);
      if (gap >= radius) continue;
      if (start) {
        const length = distance(start, end);
        if (length < 0.68 || length > WALL_LENGTH + 0.12) continue;
      }
      joint = { end, other };
      radius = gap;
    }
  }
  return joint;
}

function aimedWall(state, start, dx, dz, length) {
  const direction = Math.hypot(dx, dz);
  const end = { x: start.x + length * dx / direction, z: start.z + length * dz / direction };
  return wallSegment(start, nearestWallEnd(state, end, 0.58, start)?.end ?? end);
}

function wallSite(state, point) {
  if (point.wall) return wallSegment(point.wall.a, point.wall.b);
  const joint = nearestWallEnd(state, point, WALL_LENGTH * 0.7);
  if (joint) {
    const { end, other } = joint;
    const dx = point.x - end.x;
    const dz = point.z - end.z;
    const length = distance(end, other);
    const outwardX = (end.x - other.x) / length;
    const outwardZ = (end.z - other.z) / length;
    const straight = Math.hypot(dx, dz) < 0.2 || Math.abs(dx * outwardZ - dz * outwardX) < 0.24;
    return aimedWall(state, end, straight ? outwardX : dx, straight ? outwardZ : dz, WALL_LENGTH);
  }
  const half = WALL_LENGTH / 2;
  const x = Math.round(point.x * 2) / 2;
  const z = Math.round(point.z * 2) / 2;
  return wallSegment({ x: x - half, z }, { x: x + half, z });
}

export function aimedWallSite(state, start, end) {
  const anchor = nearestWallEnd(state, start, WALL_JOINT_RADIUS)?.end ?? start;
  const length = distance(anchor, end);
  if (length < 0.16) return buildingSite(state, 'wall', end);
  const site = aimedWall(state, anchor, end.x - anchor.x, end.z - anchor.z, clamp(length, 0.68, WALL_LENGTH));
  return buildingSite(state, 'wall', site);
}

function overlapsWallSegment({ a, b }, other) {
  const length = distance(a, b);
  const dx = (b.x - a.x) / length;
  const dz = (b.z - a.z) / length;
  const offsets = [other.a, other.b].map((end) => ({ x: end.x - a.x, z: end.z - a.z }));
  if (offsets.some((offset) => Math.abs(offset.x * dz - offset.z * dx) > 0.16)) return false;
  const [first, second] = offsets.map((offset) => offset.x * dx + offset.z * dz);
  return Math.min(length, Math.max(first, second)) - Math.max(0, Math.min(first, second)) > 0.18;
}

function insideFootprint(unit, point, shape) {
  return pointSegmentDistance(point, shape.a, shape.b) < shape.radius + unitClearance(unit.type);
}

function unitsInFootprint(state, shape) {
  for (const faction of state.factions.values()) {
    if (faction.units.some((unit) => unit.health > 0 && insideFootprint(unit, unit, shape))) return true;
  }
  return false;
}

export function buildingSite(state, type, point) {
  const definition = BUILDINGS[type];
  if (!definition || type === 'command' || !point) return { error: 'Select a building site.' };
  if (definition.tier > (state.buildings[0].tier ?? 1)) return { ...point, error: `Upgrade Command to Tier ${definition.tier} first.` };
  if (type === 'citadel') return citadelSite(state, { x: Math.round(point.x * 2) / 2, z: Math.round(point.z * 2) / 2 });
  const borderError = (site) => ({ ...site, error: 'Build in your territory or in territory held by a faction you are at war with.' });
  if (!hasConstructionAccess(state, point)) return borderError(point);
  let deposit;
  let nearest = DEPOSIT_BUILD_RADIUS;
  if (definition.deposit) {
    for (const candidate of constructionDeposits(state, definition.deposit)) {
      const gap = distance(candidate, point);
      if (gap >= nearest) continue;
      deposit = candidate;
      nearest = gap;
    }
  }
  if (definition.deposit && !deposit) {
    const name = definition.deposit === 'vent' ? 'geothermal vent' : definition.deposit === 'crystal' ? 'crystal formation'
      : `${RESOURCES[definition.deposit].name.toLowerCase()} deposit`;
    return { ...point, error: `Place on a ${name}.` };
  }
  const site = type === 'wall' ? wallSite(state, point) : deposit ? { x: deposit.x, z: deposit.z, deposit }
    : { x: Math.round(point.x * 2) / 2, z: Math.round(point.z * 2) / 2 };
  if (site.wall && distance(site.wall.a, site.wall.b) < 0.16) return { ...site, error: 'Choose two distinct wall endpoints.' };
  const shape = buildingFootprint({ ...site, type });
  if (!hasConstructionAccess(state, site)) return borderError(site);
  const { world } = state;
  const { navigation } = world;
  const insideMap = (point) => navigation.inBounds({ x: point.x - shape.radius, z: point.z - shape.radius })
    && navigation.inBounds({ x: point.x + shape.radius, z: point.z + shape.radius });
  if (!insideMap(shape.a) || !insideMap(shape.b)) return { ...site, error: 'Fit the whole structure inside the map.' };
  if (type === 'shipyard') {
    if (world.shoreDistance(site.x, site.z) > -shape.radius - 0.5) {
      return { ...site, error: 'Place the Shipyard in open water, clear of the shore.' };
    }
    if (launchPoints(state, { ...site, type }, 'frigate').next().done) {
      return { ...site, error: 'Leave enough open water for ships to launch.' };
    }
    site.biome = 'plains';
  } else if (!dryFootprint(world, shape)) return { ...site, error: 'This structure needs dry land.' };
  if (navigation.intersects(shape.a, shape.b, shape.radius, (other) => other.kind === 'ridge')) {
    return { ...site, error: 'Uncrossable ridge. Look for a pass.' };
  }
  if (navigation.intersects(shape.a, shape.b, shape.radius + BUILDING_LANE, (other) => other.kind === 'hive')) {
    return { ...site, error: 'An alien hive occupies this ground. Destroy it first.' };
  }
  if (navigation.intersects(shape.a, shape.b, shape.radius, (other) => other.kind === 'tree')) {
    // A Biomass Yard sits in a grove, so its crew clears the trees as part of the same order.
    if (type !== 'bio') return { ...site, error: 'Harvest the trees in the building footprint first.' };
    site.trees = state.world.gatherables.filter((tree) => tree.kind === 'tree' && tree.surface > 0
      && segmentGap(shape.a, shape.b, tree, tree) < shape.radius + tree.radius);
  }
  const overlapsStructure = (other) => (other.kind === 'building' || other.kind === 'wall')
    && (type !== 'wall' || other.kind !== 'wall' || distance(other.entity, site) < 0.68 || overlapsWallSegment(site.wall, other));
  // Walls may abut anything; every other pair of structures keeps a drivable lane between them.
  const within = (gap) => (other) => overlapsStructure(other)
    && segmentGap(shape.a, shape.b, other.a, other.b) < shape.radius + other.radius + gap(other) - 1e-7;
  const blocked = (gap) => navigation.intersects(shape.a, shape.b, shape.radius + BUILDING_LANE, within(gap))
    || [...state.factions.values()].some((faction) => faction.buildings.some((building) => building.citadel
      ? building.citadel.occupied.some((other) => shapesOverlap(shape, other))
      : isBlueprint(building) && within(gap)(buildingFootprint(building))));
  if (blocked(() => siteClearance)) return { ...site, error: 'This site is occupied. Leave room between structures.' };
  if (blocked((other) => (type === 'wall' || other.kind === 'wall' ? siteClearance : BUILDING_LANE))) {
    return { ...site, error: 'Too close to another structure. Leave a lane for vehicles.' };
  }
  if (unitsInFootprint(state, shape)) return { ...site, error: 'Move units out of the building footprint.' };
  return site;
}

export function availableConstructionDeposits(state, type) {
  return constructionDeposits(state, BUILDINGS[type].deposit).filter((deposit) => !buildingSite(state, type, deposit).error);
}

export function recommendedConstructionDeposits(state, type, sites = availableConstructionDeposits(state, type)) {
  const output = (site) => siteOutput(type, state.world.sample(site.x, site.z));
  const best = Math.max(...sites.map(output));
  return sites.filter((site) => output(site) === best);
}

export function highlightedMines(state, selection) {
  if (!state.buildings.some((building) => building.type === 'mine' && selection.has(building.id))) return [];
  return state.buildings.filter((building) => building.type === 'mine');
}

function simplifyStroke(points, start, end, result) {
  let split = -1;
  let deviation = 0.48;
  for (let index = start + 1; index < end; index++) {
    const gap = pointSegmentDistance(points[index], points[start], points[end]);
    if (gap > deviation) { split = index; deviation = gap; }
  }
  if (split < 0) {
    result.push(points[end]);
    return;
  }
  simplifyStroke(points, start, split, result);
  simplifyStroke(points, split, end, result);
}

export function wallStrokeSites(state, points) {
  if (!points.length) return [];
  const stroke = [points[0]];
  for (const point of points.slice(1)) {
    if (distance(stroke.at(-1), point) >= 0.66) stroke.push(point);
  }
  if (stroke.length < 2) return [buildingSite(state, 'wall', points.at(-1))];
  const path = [stroke[0]];
  simplifyStroke(stroke, 0, stroke.length - 1, path);
  const snap = (point) => nearestWallEnd(state, point, WALL_JOINT_RADIUS)?.end ?? point;
  path[0] = snap(path[0]);
  path[path.length - 1] = snap(path.at(-1));
  const sites = [];
  let affordable = Math.floor(state.resources.metal / BUILDINGS.wall.cost.metal);
  for (let index = 1; index < path.length; index++) {
    const a = path[index - 1];
    const b = path[index];
    const count = Math.ceil(distance(a, b) / WALL_LENGTH);
    const at = (t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    for (let segment = 0; segment < count; segment++) {
      const start = at(segment / count);
      const end = at((segment + 1) / count);
      if (distance(start, end) < 0.16) continue;
      const site = buildingSite(state, 'wall', { ...at((segment + 0.5) / count), wall: { a: start, b: end } });
      if (!site.error && sites.some((other) => !other.error && distance(other, site) < 0.68)) site.error = 'Overlapping wall segment.';
      if (!site.error && affordable <= 0) site.error = 'Insufficient resources for construction.';
      if (!site.error) affordable--;
      sites.push(site);
    }
  }
  return sites;
}

export function buildingLineSites(state, type, start, end) {
  if (type === 'wall') return wallStrokeSites(state, [start, end]);
  if (type === 'citadel') return [buildingSite(state, type, end)];
  const { deposit, cost } = BUILDINGS[type];
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const length = Math.hypot(dx, dz);
  const pointAt = (ratio) => ({ x: start.x + dx * ratio, z: start.z + dz * ratio });
  const segments = Math.floor(length / BUILD_LINE_SPACING);
  let points = segments ? Array.from({ length: segments + 1 }, (_, index) => pointAt(index / segments)) : [end];
  if (deposit && length) {
    const project = (point) => ((point.x - start.x) * dx + (point.z - start.z) * dz) / length ** 2;
    points = constructionDeposits(state, deposit).filter((point) =>
      distance(point, pointAt(Math.max(0, Math.min(1, project(point))))) < DEPOSIT_BUILD_RADIUS);
    points.sort((a, b) => project(a) - project(b));
    if (!points.length) points = [end];
  }
  const affordable = Math.min(...Object.entries(cost).map(([resource, amount]) => Math.floor(state.resources[resource] / amount)));
  const reserved = [];
  return points.map((point) => {
    const site = buildingSite(state, type, point);
    if (site.error) return site;
    if (reserved.some((other) => distance(other, site) < 2 * buildingFootprint({ ...site, type }).radius + 0.06)) {
      return { ...site, error: 'Leave room between structures.' };
    }
    if (reserved.length >= affordable) return { ...site, error: 'Insufficient resources for construction.' };
    reserved.push(site);
    return site;
  });
}

function constructionRovers(state, units) {
  return [...new Set(units)].filter((unit) => unit.type === 'rover' && unit.health > 0 && state.units.includes(unit));
}

function hasConstruction(unit) {
  return unitTask(unit)?.kind === 'build' || unit.queuedOrders.some((order) => order.kind === 'build');
}

function buildDuration(state, type, site) {
  const biome = site.biome ?? state.world.sample(site.x, site.z);
  return BUILDINGS[type].time / (BIOMES[biome]?.buildSpeed ?? 1);
}

function constructionFunding(state, type, site, workers) {
  const assigned = new Map();
  for (const unit of state.units) {
    const task = unitTask(unit);
    if (unit.health > 0 && task?.kind === 'build') assigned.set(task.building, (assigned.get(task.building) ?? 0) + 1);
  }
  const reach = constructionReach({ ...site, type });
  const travelTime = workers.length
    ? Math.min(...workers.map((worker) => Math.max(0, (site.citadel ? nearestCitadelEdge(worker, site.citadel.walls).gap : distance(worker, site)) - reach) / UNITS.rover.speed))
    : 0;
  const seconds = travelTime + buildDuration(state, type, site) / Math.max(1, workers.length);
  // Use current production, capped by remaining deposits, over the expected time to finish.
  const { rates } = productionDetails(state, seconds);
  const projected = Object.fromEntries(Object.entries(rates).map(([resource, rate]) =>
    [resource, state.resources[resource] + rate * seconds]));
  for (const [building, crew] of assigned) {
    if (building === site || !(building.paidProgress > 0) || building.progress >= 1 || !hasConstructionAccess(state, building)) continue;
    const expected = Math.min(1 - building.progress, seconds * crew / buildDuration(state, building.type, building));
    for (const [resource, amount] of Object.entries(BUILDINGS[building.type].cost)) projected[resource] -= expected * amount;
  }
  return Object.entries(BUILDINGS[type].cost).find(([resource, amount]) => projected[resource] + 1e-8 < amount)?.[0];
}

const fundingMessage = (resource) => resource
  ? `Projected ${RESOURCES[resource].name.toLowerCase()} is too low. Shift-click to queue this site.`
  : null;

export function constructionFundingError(state, type, site, rovers, buildAsCrew = false) {
  const available = constructionRovers(state, rovers).filter((unit) => !hasConstruction(unit));
  available.sort((a, b) => Number(Boolean(a.order)) - Number(Boolean(b.order)) || distance(a, site) - distance(b, site));
  return fundingMessage(constructionFunding(state, type, site, buildAsCrew ? available : available.slice(0, 1)));
}

function assistLeader(worker, target) {
  const seen = new Set([worker]);
  while (target?.health > 0 && !seen.has(target)) {
    if (target.order?.kind !== 'assist') return target;
    seen.add(target);
    target = target.order.target;
  }
  return null;
}

export function unitTask(unit) {
  const order = unit.order;
  return order?.kind === 'assist' ? assistLeader(unit, order.target)?.order : order;
}

export function orderRoverAssist(state, units, target, append = false) {
  if (target?.type !== 'rover' || !(target.health > 0) || !state.units.includes(target)) return 'Choose a friendly rover to assist.';
  const workers = constructionRovers(state, units).filter((unit) => unit !== target);
  if (!workers.length) return 'Select another rover to assist this one.';
  if (workers.some((unit) => !assistLeader(unit, target))) return 'Those rovers are already assisting each other through this assignment.';
  for (const worker of workers) {
    if (append && [worker.order, ...worker.queuedOrders].some((order) => order?.kind === 'assist' && order.target === target)) continue;
    setUnitOrder(worker, { kind: 'assist', target }, append);
  }
  return null;
}

export function assistConstruction(state, building, rovers, append = false) {
  if (!state.buildings.includes(building) || building.progress >= 1) return 'Select an unfinished building.';
  if (!hasConstructionAccess(state, building)) return 'Construction is paused until you are at war with the faction that holds this site.';
  const workers = constructionRovers(state, rovers);
  if (!workers.length) return 'Select a Construction Rover.';
  for (const rover of workers) {
    if (rover.order?.building === building || (append && rover.queuedOrders.some((order) => order.building === building))) continue;
    setUnitOrder(rover, { kind: 'build', building }, append);
  }
  return null;
}

export function orderBuilding(state, type, point, rovers, append = false, buildAsCrew = false) {
  const site = buildingSite(state, type, point);
  if (site.error) return site.error;
  append ||= type === 'wall';
  const available = constructionRovers(state, rovers);
  const priority = (unit) => append ? Number(Boolean(unit.order)) + unit.queuedOrders.length
    : hasConstruction(unit) ? 2 : Number(Boolean(unit.order));
  const rover = available.sort((a, b) => priority(a) - priority(b) || distance(a, site) - distance(b, site))[0];
  if (!rover) return 'Select a Construction Rover.';
  if (!append && hasConstruction(rover)) return 'All selected rovers have construction orders. Shift-click to queue another site.';
  const workers = buildAsCrew && !append ? available.filter((worker) => !hasConstruction(worker)) : [rover];
  if (!append) {
    const error = fundingMessage(constructionFunding(state, type, site, workers));
    if (error) return error;
  }
  const building = { id: state.nextId++, factionId: state.country, type, ...site, biome: site.biome ?? state.world.sample(site.x, site.z),
    progress: 0, paidProgress: 0, health: 0 };
  if (building.citadel) {
    for (const shape of building.citadel.occupied) shape.entity = building;
  }
  if (BUILDINGS[type].trains) {
    building.queue = [];
    building.rallyPoints = [];
  }
  state.buildings.push(building);
  const trees = site.trees ?? [];
  for (const [index, worker] of workers.entries()) {
    // Clear this crew member's share of the footprint's trees, then build.
    const share = trees.filter((_, treeIndex) => treeIndex % workers.length === index);
    for (const [step, tree] of share.entries()) setUnitOrder(worker, clearTreeOrder(tree), append || step > 0);
    setUnitOrder(worker, { kind: 'build', building }, append || share.length > 0);
  }
  log(state, trees.length ? `Clearing ${trees.length} tree${trees.length === 1 ? '' : 's'}, then building a ${BUILDINGS[type].name}.`
    : `${BUILDINGS[type].name} construction ordered.`);
  return null;
}

function clearTreeOrder(tree) {
  return { kind: 'harvest', deposit: tree, x: tree.x, z: tree.z, remaining: tree.surface };
}

export function removeBuilding(state, building, mode) {
  const index = state.buildings.indexOf(building);
  if (index < 0 || building.type === 'command') return 'Select a colony building to remove.';
  if (mode !== 'cancel' && mode !== 'dismantle') return 'Choose how to remove the building.';
  const unfinished = building.progress < 1;
  if (unfinished && mode === 'dismantle') return 'Use Cancel construction to remove this site.';
  if (!unfinished && mode === 'cancel') return 'Construction has finished. Use Dismantle to clear the site.';

  const blueprint = BUILDINGS[building.type];
  const refunds = (building.queue ?? []).map(({ type }) => UNITS[type].cost);
  const paid = unfinished ? building.paidProgress ?? 1 : 0;
  if (paid) refunds.push(Object.fromEntries(Object.entries(blueprint.cost).map(([resource, amount]) => [resource, amount * paid])));
  if (building.launch) refunds.push(ORBITAL_SURVEY.cost);
  for (const cost of refunds) {
    for (const [resource, amount] of Object.entries(cost)) state.resources[resource] += amount;
  }
  discardBuilding(state, building);
  log(state, unfinished ? `${blueprint.name} construction canceled.${paid ? ' Materials refunded.' : ''}`
    : `${blueprint.name} dismantled. Site cleared.`);
  return null;
}

function discardBuilding(state, building) {
  for (const unit of state.units) {
    unit.queuedOrders = unit.queuedOrders.filter((order) => order.building !== building);
    if (unit.order?.building === building) finishUnitOrder(unit);
  }
  state.buildings.splice(state.buildings.indexOf(building), 1);
  state.world.navigation.removeStructure(building);
  state.world.citadels.delete(building);
}

export function trainingQueue(state, facility = state.buildings[0]) {
  return facility.type === 'command' ? state.queue : facility.queue;
}

export function trainingTime(type, facility) {
  return UNITS[type].time / (BUILDINGS[facility.type].trainingSpeed ?? 1);
}

export function availableCrew(state) {
  const training = state.buildings.reduce((total, building) => total + (trainingQueue(state, building)?.length ?? 0), 0);
  return Math.max(0, state.population - state.units.length - carriedUnits(state).length - training);
}

export function constructionMetalCommitted(state) {
  const assigned = new Set();
  for (const unit of state.units) {
    if (unit.type !== 'rover' || unit.health <= 0) continue;
    if (unit.order?.kind === 'build') assigned.add(unit.order.building);
    for (const order of unit.queuedOrders) {
      if (order.kind === 'build') assigned.add(order.building);
    }
  }
  let committed = 0;
  for (const building of state.buildings) {
    if (building.progress < 1 && assigned.has(building)) {
      committed += (BUILDINGS[building.type].cost.metal ?? 0) * (1 - (building.paidProgress ?? 1));
    }
  }
  return committed;
}

export function trainingResourceError(state, cost, committedMetal = constructionMetalCommitted(state)) {
  if (!canAfford(state, cost)) return 'Insufficient resources to recruit this unit.';
  if (cost.metal > 0 && state.resources.metal - committedMetal + 1e-8 < cost.metal) {
    return 'Metal is committed to construction. Wait for more metal or cancel a construction order.';
  }
  return null;
}

export function queueUnit(state, type, quantity = 1, facility = state.buildings[0]) {
  return queueTraining(state, type, quantity, [facility]).error;
}

export function queueTraining(state, type, quantity, facilities) {
  const definition = UNITS[type];
  if (!definition) return { error: 'Choose a unit to train.' };
  const candidates = facilities.filter((facility) => state.buildings.includes(facility) && BUILDINGS[facility.type].trains?.includes(type));
  if (!candidates.length) return { error: 'Select a building that trains this unit.' };
  const ready = candidates.filter((facility) => facility.progress === 1 && facility.health > 0);
  if (!ready.length) return { error: 'Training requires an operational building.' };
  const available = availableCrew(state);
  if (available <= 0) return { error: 'No colonists available to crew another unit.' };
  const limit = Math.min(Math.ceil(quantity) * ready.length, available);
  const committedMetal = constructionMetalCommitted(state);
  let count = 0;
  while (count < limit) {
    const error = trainingResourceError(state, definition.cost, committedMetal);
    if (error) {
      if (!count) return { error };
      break;
    }
    const facility = ready[count % ready.length];
    spend(state, definition.cost);
    trainingQueue(state, facility).push({ type, remaining: trainingTime(type, facility) });
    count++;
  }
  if (!count) return { error: 'Insufficient resources to recruit this unit.' };
  const facilitiesUsed = Math.min(count, ready.length);
  if (facilities.length > 1) {
    log(state, `${count} queued across ${facilitiesUsed} of ${facilities.length} selected factories.`);
  } else {
    const [facility] = ready;
    const name = facility.type === 'command' ? 'Command' : BUILDINGS[facility.type].name;
    log(state, count === 1 ? `${definition.name} queued at ${name}.` : `${count} units queued at ${name}.`);
  }
  return { error: null, count, facilitiesUsed };
}

export function orderCommandUpgrade(state) {
  const command = state.buildings[0];
  const tier = (command.tier ?? 1) + 1;
  const upgrade = COMMAND_TIERS[tier];
  if (!upgrade) return 'Command is already Tier 3.';
  if (command.upgrade) return 'A Command upgrade is already in progress.';
  if (command.health <= 0) return 'Repair the Command Center before upgrading.';
  if (!canAfford(state, upgrade.cost)) return 'Insufficient resources for the Command upgrade.';
  spend(state, upgrade.cost);
  command.upgrade = { tier, remaining: upgrade.time };
  log(state, `Upgrading Command to Tier ${tier}.`);
  return null;
}

export function orderCitadelShield(state, citadel) {
  if (!state.world.citadels.has(citadel) || citadel.factionId !== state.country || citadel.health <= 0) {
    return 'Select an operational Citadel.';
  }
  if (citadel.shield) return 'This Citadel already has a shield.';
  if (citadel.shieldUpgrade) return 'Shield installation is already in progress.';
  if (!canAfford(state, CITADEL_SHIELD.cost)) return 'Insufficient resources for the Citadel Shield.';
  spend(state, CITADEL_SHIELD.cost);
  citadel.shieldUpgrade = { remaining: CITADEL_SHIELD.time };
  log(state, 'Installing the Citadel Shield.');
  return null;
}

function advanceShieldInstallations(state, dt) {
  for (const citadel of state.world.citadels) {
    if (citadel.factionId !== state.country || !citadel.shieldUpgrade || citadel.health <= 0) continue;
    citadel.shieldUpgrade.remaining -= dt;
    if (citadel.shieldUpgrade.remaining > 1e-8) continue;
    citadel.shieldUpgrade = null;
    citadel.shield = { health: CITADEL_SHIELD.health, powered: false, hitAt: -Infinity, impacts: [] };
    log(state, 'Citadel Shield installed.');
  }
}

function operationalUplink(state, uplink) {
  return uplink?.type === 'uplink' && uplink.progress === 1 && uplink.health > 0 && state.buildings.includes(uplink);
}

export function setSurveyTarget(state, uplink, point) {
  if (!operationalUplink(state, uplink)) return 'Select an operational Orbital Uplink.';
  if (uplink.launch || uplink.satellite) return 'This uplink is already assigned to a satellite.';
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.z) || point.x < MAP_MIN_X || point.x > MAP_MAX_X
    || point.z < MAP_MIN_Z || point.z > MAP_MAX_Z) return 'Choose a survey area on the map.';
  uplink.surveyTarget = { x: point.x, z: point.z };
  return null;
}

export function orderSurveySatellite(state, uplink) {
  if (!operationalUplink(state, uplink)) return 'Select an operational Orbital Uplink.';
  if (uplink.satellite || uplink.launch) return 'This uplink is already assigned to a satellite.';
  if (!uplink.surveyTarget) return 'Select a survey area before launching.';
  if (!canAfford(state, ORBITAL_SURVEY.cost)) return 'Insufficient resources for a Survey Satellite.';
  spend(state, ORBITAL_SURVEY.cost);
  uplink.launch = { target: { ...uplink.surveyTarget }, remaining: ORBITAL_SURVEY.time };
  log(state, 'Survey Satellite launch sequence started.');
  return null;
}

export function orbitalVision(state) {
  return state.research.has('network') ? 40 : ORBITAL_SURVEY.vision;
}

export function orderResearch(state, id) {
  if (!Object.hasOwn(RESEARCH, id)) return 'Choose a research project.';
  const definition = RESEARCH[id];
  const command = state.buildings[0];
  if (command.tier < definition.tier) return `Upgrade to Tier ${definition.tier} to begin research.`;
  if (command.health <= 0) return 'Repair the Command Center before starting research.';
  if (state.research.has(id)) return 'This project is already complete.';
  if (definition.requires && !state.research.has(definition.requires)) return `Research ${RESEARCH[definition.requires].name} first.`;
  if (state.researchProject) return 'Another research project is already in progress.';
  if (!canAfford(state, definition.cost)) return 'Insufficient resources for this project.';
  spend(state, definition.cost);
  state.researchProject = { id, remaining: definition.time };
  log(state, `Research started · ${definition.name}.`);
  return null;
}

function advanceResearch(state, dt) {
  const project = state.researchProject;
  if (!project || state.buildings[0].health <= 0) return;
  project.remaining -= dt;
  if (project.remaining > 1e-8) return;
  state.research.add(project.id);
  state.researchProject = null;
  if (project.id === 'network') {
    for (const satellite of state.satellites) satellite.vision = orbitalVision(state);
  }
  log(state, `Research complete · ${RESEARCH[project.id].name}.`);
}

function advanceCommandUpgrade(state, dt) {
  const command = state.buildings[0];
  const upgrade = command.upgrade;
  if (!upgrade || command.health <= 0) return;
  upgrade.remaining -= dt;
  if (upgrade.remaining > 1e-8) return;
  const oldHealth = maxBuildingHealth(command);
  command.tier = upgrade.tier;
  command.health += maxBuildingHealth(command) - oldHealth;
  command.upgrade = null;
  log(state, `Command reached Tier ${command.tier}. Tier ${command.tier} construction unlocked.`);
}

export function setProductionRepeat(command, enabled) {
  command.repeatProduction = enabled;
  if (!enabled) command.repeatBacklog.length = 0;
}

export const isMilitary = (entity) => Boolean(UNITS[entity.type]?.combat);

const isNaval = (entity) => Boolean(UNITS[entity.type]?.naval);
const isWarship = (entity) => isNaval(entity) && isMilitary(entity);
export const isAir = (entity) => Boolean(UNITS[entity?.type]?.air);
// Everything that walks or drives, as opposed to ships and aircraft.
const isGround = (entity) => !isNaval(entity) && !isAir(entity);
// Weapons marked 'only' fire at aircraft alone; those without the mark cannot reach them at all.
export const canHit = (weapon, target) => isAir(target) ? Boolean(weapon.air) : weapon.air !== 'only';

function intrudingUnits(state, other) {
  return state.units.filter((unit) => unit.health > 0 && isMilitary(unit) && territoryOwner(state.world, unit) === other
    && !inPassage(state, unit, unit.order, other));
}

// Warships and aircraft may pass through a foreign country on their way somewhere else. Stopping there, or heading for it, is an intrusion.
function inPassage(state, unit, order, owner) {
  if (isGround(unit) || !order || order.kind === 'hold' || order.intentFaction === owner || state.diplomacy.canAttack(state.country, owner)) return false;
  return [orderDestination(order), order.loop].every((end) => !end || (Number.isFinite(end.x) && territoryOwner(state.world, end) !== owner));
}

function militaryStrength(state) {
  return [...state.units, ...carriedUnits(state), ...state.buildings].reduce((total, entity) => {
    const weapon = (UNITS[entity.type] ?? BUILDINGS[entity.type]).combat;
    return total + (weapon && entity.health > 0 && (entity.progress ?? 1) === 1
      ? (entity.health / 12 + weapon.damage / weapon.cooldown) * (entity.progress === undefined ? 1 : 0.65) : 0);
  }, 0);
}

// How tempting a rival's deposits are. Distance is judged relative to how far apart the two
// colonies are, so deposits on the near side of a distant rival's territory still count.
// Strength that can actually take the field: units only, no towers or command batteries.
function fieldStrength(state) {
  return combinedStrength([...state.units, ...carriedUnits(state)]);
}

function combinedStrength(units) {
  return units.reduce((total, unit) => {
    const weapon = UNITS[unit.type].combat;
    return total + (weapon && unit.health > 0 ? unit.health / 12 + weapon.damage / weapon.cooldown : 0);
  }, 0);
}

// Ships cannot hold ground and tanks cannot hold the sea, so AI commanders weigh the two separately.
const landStrength = (state) => combinedStrength([...state.units, ...carriedUnits(state)].filter(isGround));
const seaStrength = (state) => combinedStrength(state.units.filter(isNaval));

function territorialValue(state, other) {
  const gap = Math.max(35, distance(state.home, other.home));
  let value = 0;
  for (const site of state.world.deposits) {
    if (!site.amount || territoryOwner(state.world, site) !== other.country) continue;
    const reach = distance(state.home, site) / gap;
    value += Math.max(0, 1.6 - reach) * (state.resources[site.type] < 80 ? 1 : 0.4);
  }
  return Math.min(value, 12);
}

function orderDestination(order) {
  return order?.target ?? order?.building ?? order;
}

function crossesTerritory(world, start, end, predicate) {
  const length = distance(start, end);
  const steps = Math.max(1, Math.ceil(length));
  for (let step = 1; step <= steps; step++) {
    const x = start.x + (end.x - start.x) * step / steps;
    const z = start.z + (end.z - start.z) * step / steps;
    if (predicate(territoryOwner(world, { x, z }))) return true;
  }
  return false;
}

function cancelAttacks(state, other) {
  const targetsFaction = (order) => (order?.kind === 'attack' && order.target.factionId === other)
    || (state.world.defeatedFactions.has(other) && order?.intentFaction === other);
  for (const unit of state.units) {
    unit.queuedOrders = unit.queuedOrders.filter((order) => !targetsFaction(order));
    if (targetsFaction(unit.order)) finishUnitOrder(unit);
  }
}

function retreatDestination(state, unit, other) {
  const heading = Math.atan2(state.home.z - unit.z, state.home.x - unit.x);
  let best;
  let bestDistance = Infinity;
  for (let direction = 0; direction < 16; direction++) {
    const angle = heading + direction * Math.PI / 8;
    for (let length = 1; length <= Math.min(bestDistance, MAP_WIDTH); length += 1) {
      const point = { x: unit.x + Math.cos(angle) * length, z: unit.z + Math.sin(angle) * length };
      if (point.x < MAP_MIN_X || point.x > MAP_MAX_X || point.z < MAP_MIN_Z || point.z > MAP_MAX_Z) break;
      if (!canTravelAt(state.world, unit.type, point)) continue;
      const owner = territoryOwner(state.world, point);
      if (owner === other) continue;
      if (!owner || owner === state.country) {
        best = point;
        bestDistance = length;
      }
      break;
    }
  }
  return best ?? (UNITS[unit.type].naval ? unit : state.home);
}

function retreatUnit(state, unit, other) {
  setUnitOrder(unit, { kind: 'withdraw', fromFaction: other, ...retreatDestination(state, unit, other) });
}

function withdrawForces(state, other) {
  for (const unit of state.units.filter(isMilitary)) {
    if (territoryOwner(state.world, unit) === other) {
      retreatUnit(state, unit, other);
      continue;
    }
    const enters = (order) => {
      const destination = orderDestination(order);
      return order?.intentFaction === other || (destination && crossesTerritory(state.world, unit, destination, (id) => id === other));
    };
    unit.queuedOrders = unit.queuedOrders.filter((order) => !enters(order));
    if (enters(unit.order)) finishUnitOrder(unit);
  }
}

function protectedBorder(state, other) {
  const pair = state.diplomacy.between(state.country, other);
  return pair && (pair.state === STANCE.CEASEFIRE || (pair.state !== STANCE.WAR && pair.cooldownUntil > state.time));
}

function trackMilitaryTerritory(state, unit, order) {
  const owner = territoryOwner(state.world, unit);
  // A closed border does not reach the sky, as long as the aircraft only crosses it.
  if (isAir(unit) && owner && owner !== state.country && inPassage(state, unit, order, owner)) return;
  if (owner && owner !== state.country && protectedBorder(state, owner) && !['withdraw', 'board'].includes(order?.kind)) {
    unit.territory = owner;
    retreatUnit(state, unit, owner);
    return;
  }
  if (owner === unit.territory || (owner && owner !== state.country && inPassage(state, unit, order, owner))) return;
  unit.territory = owner;
  if (!owner || owner === state.country || state.diplomacy.canAttack(state.country, owner)) return;
  if (order?.kind !== 'withdraw') {
    const deliberate = order?.intentFaction === owner || (state.controller === 'human'
      && order?.kind === 'move' && territoryOwner(state.world, order) === owner);
    state.diplomacy.beginIncident(state.country, owner, 'border', deliberate);
  }
}

function advanceUnit(state, unit, target, dt, range, reachCheck, order = unit.order) {
  if (unit.wallPosition || target.citadelDeck) {
    const moved = advanceCitadelInfantry(state, unit, target, dt, range, order);
    if (moved !== null) return moved;
  }
  if (isAir(unit)) return flyUnit(state, unit, target, dt, range, order);
  return advanceGroundUnit(state, unit, target, dt, range, reachCheck, order);
}

// Moves an aircraft straight toward a point and reports whether it got there.
function glide(unit, point, travel) {
  const gap = distance(unit, point);
  if (gap > 0.01) unit.heading = Math.atan2(point.x - unit.x, point.z - unit.z);
  const step = Math.min(1, travel / Math.max(gap, 1e-6));
  unit.x += (point.x - unit.x) * step;
  unit.z += (point.z - unit.z) * step;
  return gap <= travel + 1e-6;
}

const turnBetween = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
// Fast aircraft cannot turn on the spot: they fly along their heading and curve toward the point. Returns how far off the nose it still is.
function bank(unit, point, speed, dt) {
  const off = turnBetween(unit.heading, Math.atan2(point.x - unit.x, point.z - unit.z));
  const limit = UNITS[unit.type].turnRate * dt;
  unit.heading += clamp(off, -limit, limit);
  unit.x = clamp(unit.x + Math.sin(unit.heading) * speed * dt, MAP_MIN_X, MAP_MAX_X - 0.01);
  unit.z = clamp(unit.z + Math.cos(unit.heading) * speed * dt, MAP_MIN_Z, MAP_MAX_Z - 0.01);
  return Math.abs(off);
}

function flyUnit(state, unit, target, dt, range, order) {
  const travel = Math.min(UNITS[unit.type].speed, order?.pace ?? Infinity) * dt;
  unit.route = null;
  unit.pass = null;
  const gap = distance(unit, target);
  // Close to the destination everything can hover into place.
  if (UNITS[unit.type].turnRate && gap > range + 8) bank(unit, target, travel / dt, dt);
  else if (gap > range + 0.0001) glide(unit, target, Math.min(travel, gap - range));
  if (isMilitary(unit)) trackMilitaryTerritory(state, unit, order);
  return distance(unit, target) <= range + 0.0001;
}

// Gunships hover within range. Fighters and bombers cannot stop: they sweep over the target and come around again.
function flyAttack(state, unit, aim, dt, order) {
  const { strafe, combat } = UNITS[unit.type];
  const gap = distance(unit, aim);
  // A strike group keeps together until it is over the target.
  const speed = gap > 25 ? Math.min(UNITS[unit.type].speed, order?.pace ?? Infinity) : UNITS[unit.type].speed;
  if (!strafe) {
    if (gap > combat.range * 0.9) glide(unit, aim, speed * dt);
    else unit.heading = Math.atan2(aim.x - unit.x, aim.z - unit.z);
  } else if (unit.pass) {
    bank(unit, unit.pass, speed, dt);
    if (distance(unit, unit.pass) < 1.8 || state.time > unit.pass.until) unit.pass = null;
  } else {
    const off = bank(unit, aim, speed, dt);
    if (distance(unit, aim) < 0.7 || gap < strafe * 0.6 && off > 1.2) {
      const away = unit.heading + (unit.id % 2 ? 0.45 : -0.45);
      unit.pass = { x: clamp(unit.x + Math.sin(away) * strafe, MAP_MIN_X, MAP_MAX_X - 0.01),
        z: clamp(unit.z + Math.cos(away) * strafe, MAP_MIN_Z, MAP_MAX_Z - 0.01), until: state.time + strafe / speed * 1.5 };
    }
  }
  trackMilitaryTerritory(state, unit, order);
}

// Hovering aircraft drift apart instead of stacking up on one spot.
function spreadAircraft(state, dt) {
  for (const unit of state.units) if (unit.pass && !unit.order && !unit.engaged) unit.pass = null;
  const hovering = state.units.filter((unit) => isAir(unit) && unit.health > 0 && !unit.pass && (!unit.order || unit.engaged || ['attack', 'hold'].includes(unit.order.kind))
    && !(UNITS[unit.type].strafe && (unit.engaged || unit.order?.kind === 'attack')));
  for (const [index, unit] of hovering.entries()) {
    for (const other of hovering.slice(index + 1)) {
      const gap = distance(unit, other);
      const spacing = (UNITS[unit.type].radius + UNITS[other.type].radius) * 1.4;
      if (gap >= spacing) continue;
      const angle = gap > 0.01 ? Math.atan2(other.x - unit.x, other.z - unit.z) : unit.id * 2.4;
      const push = Math.min(dt * 1.4, (spacing - gap) / 2);
      for (const [plane, side] of [[unit, -1], [other, 1]]) {
        plane.x = clamp(plane.x + Math.sin(angle) * push * side, MAP_MIN_X, MAP_MAX_X - 0.01);
        plane.z = clamp(plane.z + Math.cos(angle) * push * side, MAP_MIN_Z, MAP_MAX_Z - 0.01);
      }
    }
  }
}

function onCitadelWall(unit) {
  return (unit?.wallPosition?.stairProgress ?? 0) >= 0.6 ? unit.wallPosition.building : null;
}

function advanceCitadelInfantry(state, unit, target, dt, range, order) {
  const { world } = state;
  const destination = target.citadelDeck;
  if (unit.wallPosition && !world.citadels.has(unit.wallPosition.building)) unit.wallPosition = null;
  const current = unit.wallPosition;
  const building = current?.building ?? destination;
  if (!building) return null;
  if (!world.citadels.has(building) || building.factionId !== unit.factionId || !['infantry', 'sentinel'].includes(unit.type)) return true;
  if (current?.stairProgress === 1 && order?.kind === 'attack'
    && distance(unit, target) <= range && canFireAt(state, unit, target)) return false;

  const layout = building.citadel;
  const deckGoal = destination === building ? nearestCitadelEdge(target, layout.border) : null;
  const walking = current?.stairProgress === 1 && !current.stair;
  if (!unit.wallRoute || unit.wallRoute.target !== target || unit.wallRoute.building !== building) {
    const chooseStair = (goal) => layout.stairs.reduce((best, next) => !best || goal(next) < goal(best) ? next : best, null);
    // Units halfway up a stair reverse or finish that flight before taking another route.
    const stair = current?.stair ?? (!current
      ? chooseStair((next) => distance(unit, next.foot) + distance(next.top, deckGoal.point))
      : !deckGoal ? chooseStair((next) => distance(unit, next.top) + distance(next.foot, target)) : null);
    unit.wallRoute = { target, building, stair, deckGoal, points: null };
  }
  const route = unit.wallRoute;
  if (!current) {
    if (!advanceGroundUnit(state, unit, route.stair.foot, dt, 0.08, null, order)) return false;
    unit.wallPosition = { building, stair: route.stair, stairProgress: 0, edge: route.stair.edge };
    unit.route = null;
    return false;
  }
  const speed = UNITS[unit.type].speed;
  if (!walking) {
    const stair = current.stair;
    const direction = deckGoal ? 1 : -1;
    const progress = clamp(current.stairProgress + dt * speed * 0.78 / distance(stair.top, stair.foot) * direction, 0, 1);
    current.stairProgress = progress;
    unit.x = stair.foot.x + (stair.top.x - stair.foot.x) * progress;
    unit.z = stair.foot.z;
    unit.heading = (stair.top.x > stair.foot.x ? 1 : -1) * direction * Math.PI / 2;
    if (progress === 0 && direction < 0) { unit.wallPosition = null; unit.wallRoute = null; }
    if (progress === 1) { current.stair = null; route.points = null; }
    return false;
  }
  const finish = route.deckGoal?.point ?? route.stair.top;
  const finishEdge = route.deckGoal?.edge.index ?? route.stair.edge;
  route.points ??= citadelDeckRoute(layout, unit, current.edge, finish, finishEdge);
  let remaining = speed * dt;
  while (route.points.length && remaining > 0) {
    const next = route.points[0];
    const gap = distance(unit, next);
    if (gap > 0) {
      const step = Math.min(gap, remaining);
      const dx = next.x - unit.x;
      const dz = next.z - unit.z;
      unit.x += dx * step / gap;
      unit.z += dz * step / gap;
      unit.heading = Math.atan2(dx, dz);
      remaining -= step;
    }
    if (distance(unit, next) < 1e-6) route.points.shift();
    current.edge = nearestCitadelEdge(unit, layout.border).edge.index;
  }
  if (route.points.length) return false;
  if (deckGoal) return true;
  current.stair = route.stair;
  return false;
}

// Where troops may set foot under an order. AI armies also keep out of countries they are at peace with; ships may pass through.
function borderPass(state, order, naval = false) {
  const { world, country, diplomacy } = state;
  const plannedAI = state.controller === 'ai' && !naval && (order?.patrol || order?.intentFaction || order?.kind === 'attack');
  return (point) => {
    const owner = territoryOwner(world, point);
    if (!owner || owner === country || owner === order?.fromFaction) return true;
    if (protectedBorder(state, owner)) return false;
    return !plannedAI || owner === order?.intentFaction || diplomacy.canAttack(country, owner);
  };
}

function advanceGroundUnit(state, unit, target, dt, range, reachCheck, order) {
  const { world } = state;
  const definition = UNITS[unit.type];
  const military = isMilitary(unit);
  const allowed = military ? borderPass(state, order, definition.naval) : null;
  const canReach = reachCheck ?? (['attack', 'build', 'repair', 'harvest', 'capture'].includes(order?.kind)
    ? (point) => world.navigation.clearShot(point, target) : null);
  const radius = unitHitRadius(unit.type);
  const speed = definition.swimSpeed && world.isWater(unit.x, unit.z) ? definition.swimSpeed
    : Math.min(definition.speed, order?.pace ?? Infinity);
  const neighbors = nearbyUnits(state, unit, speed * dt + 4, unit);
  const traffic = neighbors.length ? (from, to) => unitInPath(neighbors, from, to, radius) : null;
  if (order?.kind === 'move' && distance(unit, target) < 2) {
    const blocker = traffic?.(target, target);
    if (blocker && !blocker.order) range = Math.max(range, radius + unitHitRadius(blocker.type) + distance(blocker, target) + 0.05);
  }
  const reached = travelEntity(world, unit, target, dt, state.time,
    speed, unitClearance(unit.type), range, allowed, canReach, traffic);
  if (military) trackMilitaryTerritory(state, unit, order);
  return reached;
}

function travelEntity(world, entity, target, dt, time, speed, clearance, range, allowed, canReach, traffic) {
  const { navigation } = world;
  const definition = UNITS[entity.type];
  const territoryAllows = allowed;
  if (world.hasWater && !definition?.swimSpeed) {
    allowed = (point) => canTravelAt(world, entity.type, point) && (!territoryAllows || territoryAllows(point));
  }
  // Lines are only sampled every half unit, so a route planned right along the waterline could cut a corner the
  // unit then refuses to cross. Plan a little clear of it, except right beside the unit and its goal.
  const planned = !world.hasWater || definition?.swimSpeed ? allowed
    : (point) => allowed(point) && (Math.abs(world.shoreDistance(point.x, point.z)) > SHORE_ROUTE_MARGIN
      || distance(point, entity) < 1.2 || distance(point, target) < 1.2);
  const arrived = () => distance(entity, target) <= range + 0.0001 && (!canReach || canReach(entity));
  if (arrived()) return true;
  let route = entity.route;
  const shifted = route ? distance(route.goal, target) : Infinity;
  // A search that finds no way through covers the whole map, so failed ones wait longer each time before trying again.
  // A distant target may drift a little before the way there needs planning again.
  const searchAgain = !route || (route.reaches ? shifted > Math.max(1.25, distance(entity, target) * 0.12) || !route.points.length
    : shifted > 12 || (time >= route.recheckAt && (shifted > 1.25 || route.openings !== navigation.openings))
      || (time >= route.retryAt && !route.points.length));
  if (searchAgain) {
    const water = definition?.swimSpeed ? undefined : Boolean(definition?.naval);
    let found = navigation.route(entity, target, clearance, range, planned, canReach, null, water);
    // A boxed-in rover may squeeze through gaps that look open but are narrower than its full clearance.
    if (!found.reaches && entity.type === 'rover' && clearance > ROVER_SQUEEZE_CLEARANCE) {
      const squeeze = navigation.route(entity, target, ROVER_SQUEEZE_CLEARANCE, range, allowed, canReach);
      if (squeeze.reaches) found = { ...squeeze, clearance: ROVER_SQUEEZE_CLEARANCE };
    }
    const failures = found.reaches ? 0 : shifted <= 12 ? (route?.failures ?? 0) + 1 : 1;
    route = { ...found, goal: { x: target.x, z: target.z }, openings: navigation.openings, failures,
      retryAt: time + 4 * 2 ** Math.min(3, Math.max(0, failures - 1)), recheckAt: time + Math.min(8, Math.max(0, failures - 1) * 2) };
    entity.route = route;
  }
  let travel = speed * dt;
  while (travel > 0.0001 && route.points.length && !arrived()) {
    const waypoint = route.points[0];
    const gap = distance(entity, waypoint);
    if (gap < 0.0001) { route.points.shift(); continue; }
    const step = Math.min(travel, gap);
    const dx = (waypoint.x - entity.x) * step / gap;
    const dz = (waypoint.z - entity.z) * step / gap;
    const next = { x: entity.x + dx, z: entity.z + dz };
    if (!navigation.clearLine(entity, next, route.clearance ?? clearance, allowed)) {
      entity.route = null;
      return false;
    }
    if (traffic?.(entity, next)) {
      if (time >= (route.avoidAt ?? 0)) {
        let destination = target;
        let bypass = -1;
        let from = entity;
        let lookAhead = 8;
        for (const [index, point] of route.points.entries()) {
          const length = distance(from, point);
          if (length > lookAhead) {
            const fraction = lookAhead / length;
            destination = { x: from.x + (point.x - from.x) * fraction, z: from.z + (point.z - from.z) * fraction };
            bypass = index;
            break;
          }
          lookAhead -= length;
          from = point;
        }
        const local = bypass >= 0;
        const detour = navigation.route(entity, destination, clearance, local ? 0.05 : range,
          planned, local ? null : canReach, (from, to) => !traffic(from, to));
        route.avoidAt = time + (detour.reaches ? 0.35 : 0.7);
        if (detour.reaches && local) route.points.splice(0, bypass, ...detour.points);
        else if (detour.reaches) Object.assign(route, detour);
      }
      return false;
    }
    entity.heading = Math.atan2(next.x - entity.x, next.z - entity.z);
    Object.assign(entity, next);
    travel -= step;
    if (distance(entity, waypoint) < 0.0001) route.points.shift();
  }
  return arrived();
}

const constructionReach = (building) => Math.max(1.5, buildingFootprint(building).radius + unitClearance('rover') + 0.26);

function approachConstruction(state, unit, building, dt, order) {
  const citadel = building.citadel;
  if (!citadel) {
    const shape = isBlueprint(building) ? buildingFootprint(building) : null;
    const canReach = shape ? (point) => !insideFootprint(unit, point, shape) && state.world.navigation.clearShot(point, building) : null;
    return advanceUnit(state, unit, building, dt, constructionReach(building), canReach, order);
  }
  if (isBlueprint(building)) {
    // Heavy equipment can grade from the verge before the rover moves up to the cleared wall.
    if (citadelGroundDepth(unit.x, unit.z, citadel) >= -7) return true;
    return advanceUnit(state, unit, building, dt, 26, (point) => citadelGroundDepth(point.x, point.z, citadel) >= -7, order);
  }
  const { navigation } = state.world;
  if (unit.constructionTarget?.building !== building || (unit.route && !unit.route.reaches && !unit.route.points.length)) {
    const candidates = citadel.walls.map((edge) => nearestCitadelEdge(unit, [edge])).sort((a, b) => a.gap - b.gap);
    const index = unit.constructionTarget?.building === building ? (unit.constructionTarget.index + 1) % candidates.length : 0;
    unit.constructionTarget = { building, index, point: candidates[index].point };
  }
  const { point } = unit.constructionTarget;
  const canReach = (from) => !citadel.occupied.some((shape) => insideFootprint(unit, from, shape)) && navigation.clearShot(from, building, point);
  return advanceUnit(state, unit, point, dt, CITADEL_WALL_RADIUS + unitClearance(unit.type) + 0.54, canReach, order);
}

function nearestClearSite(point, suitable) {
  // Try close half-tile positions first. Expand in map units so a dense base does not stop earthwork.
  for (let radius = 0.5; radius <= Math.hypot(MAP_WIDTH, MAP_DEPTH); radius += radius < 12 ? 0.5 : 1) {
    const steps = Math.max(8, Math.ceil(2 * Math.PI * radius));
    for (let i = 0; i < steps; i++) {
      const angle = i * 2 * Math.PI / steps;
      const candidate = { x: Math.round((point.x + Math.cos(angle) * radius) * 2) / 2,
        z: Math.round((point.z + Math.sin(angle) * radius) * 2) / 2 };
      if (suitable(candidate)) return candidate;
    }
  }
  return null;
}

function shiftedFootprint(entity, point) {
  const destination = { ...entity, ...point };
  if (entity.wall) {
    const shift = ({ x, z }) => ({ x: x + point.x - entity.x, z: z + point.z - entity.z });
    destination.wall = { a: shift(entity.wall.a), b: shift(entity.wall.b) };
  }
  return destination;
}

function gradeCitadelSite(state, building) {
  const { world, factions, hostiles } = state;
  const { navigation } = world;
  const layout = building.citadel;
  building.baseHeight = citadelFoundationHeight(world, layout);
  building.rampHeight = world.elevation(layout.ramp.b.x, layout.ramp.b.z);
  world.earthworks.push({ x: building.x, z: building.z, baseHeight: building.baseHeight, rampHeight: building.rampHeight,
    citadel: { center: layout.center, ramp: { a: layout.ramp.a, b: layout.ramp.b } } });
  navigation.cutRidges((ridge) => citadelRidgeCuts(ridge, layout));

  for (const node of world.gatherables) {
    if (!(node.surface > 0) || citadelGroundDepth(node.x, node.z, layout) < -(node.radius ?? 0)) continue;
    node.surface = 0;
    navigation.removeStructure(node);
    world.harvestedGatherables.push(node);
  }
  for (const hive of hostiles) {
    if (hive.kind === 'hive' && hive.health > 0 && citadelGroundDepth(hive.x, hive.z, layout) >= -HIVE_RADIUS) destroyHive(state, hive);
  }

  const colonies = [...factions.values()];
  const structures = colonies.flatMap((faction) => faction.buildings);
  const units = [...colonies.flatMap((faction) => faction.units).filter((unit) => unit.health > 0),
    ...hostiles.filter((enemy) => enemy.kind !== 'hive' && enemy.health > 0)];
  const mustMove = (shape) => layout.occupied.some((part) => shapesOverlap(part, shape));
  const blocked = (shape, entity, spacing = 0) => {
    const { a, b, radius } = shape;
    const inBounds = (point) => navigation.inBounds({ x: point.x - radius, z: point.z - radius })
      && navigation.inBounds({ x: point.x + radius, z: point.z + radius });
    return !inBounds(a) || !inBounds(b) || mustMove(shape)
      || !dryFootprint(world, shape)
      || navigation.intersects(a, b, radius + spacing, (other) => other.entity !== entity)
      || structures.some((other) => other !== entity && (isBlueprint(other) || other.citadel)
        && buildingFootprints(other).some((footprint) => shapesOverlap(shape, footprint, spacing)));
  };
  let moved = 0;
  const shiftedDeposits = new Map();
  const moveDeposit = (deposit, point) => {
    shiftedDeposits.set(deposit, { x: point.x - deposit.x, z: point.z - deposit.z });
    Object.assign(deposit, point);
  };
  const extractors = new Set();
  for (const other of structures) {
    if (other.deposit) extractors.add(other.deposit);
    if (other.citadel || !mustMove(buildingFootprint(other))) continue;
    const clear = nearestClearSite(other, (point) => {
      const shape = buildingFootprint(shiftedFootprint(other, point));
      return !blocked(shape, other, other.wall ? siteClearance : BUILDING_LANE)
        && !units.some((unit) => pointSegmentDistance(unit, shape.a, shape.b) < shape.radius + 1);
    });
    if (!clear) continue;
    navigation.removeStructure(other);
    const destination = shiftedFootprint(other, clear);
    Object.assign(other, destination);
    if (other.deposit) moveDeposit(other.deposit, clear);
    if (!isBlueprint(other)) navigation.addStructure(other, buildingFootprint(other));
    moved++;
  }
  for (const site of [...world.deposits, ...world.outposts]) {
    if (extractors.has(site) || !mustMove({ a: site, b: site, radius: 0.85 })) continue;
    const clear = nearestClearSite(site, (point) => !blocked({ a: point, b: point, radius: 0.85 }, site));
    if (clear) moveDeposit(site, clear);
  }
  for (const unit of units) {
    const radius = UNITS[unit.type] ? unitClearance(unit.type) : 0.9;
    if (mustMove({ a: unit, b: unit, radius })) {
      const clear = nearestClearSite(unit, (point) => !blocked({ a: point, b: point, radius }, unit)
        && !units.some((other) => other !== unit && distance(other, point) < radius + 0.9));
      if (clear) {
        Object.assign(unit, clear);
        if (unit.factionId) unit.territory = territoryOwner(world, unit);
      }
    }
    for (const order of [unit.order, ...(unit.queuedOrders ?? [])]) {
      const shift = order?.kind === 'harvest' && shiftedDeposits.get(order.deposit);
      if (shift) { order.x += shift.x; order.z += shift.z; }
    }
    unit.route = null;
  }
  if (moved) log(state, `Citadel earthwork moved ${moved} ${moved === 1 ? 'structure' : 'structures'} clear of the perimeter.`);
}

export function orderFactionAttack(state, units, target, append = false) {
  const enemy = state.factions.get(target?.factionId);
  const armed = units.filter((unit) => unit.factionId === state.country && unit.health > 0 && isMilitary(unit));
  if (!armed.length) return { error: 'Select a military unit to attack.' };
  const attackers = armed.filter((unit) => canHit(UNITS[unit.type].combat, target));
  if (!attackers.length) return { error: isAir(target) ? 'These units cannot hit aircraft.' : 'Interceptors can only attack aircraft.' };
  if (!enemy || enemy === state || target.health <= 0 || (!enemy.units.includes(target) && !enemy.buildings.includes(target))) {
    return { error: 'Choose a foreign unit or structure.' };
  }
  if (!state.diplomacy.canAttack(state.country, enemy.country)) {
    const error = state.diplomacy.beginIncident(state.country, enemy.country, 'attack');
    return error ? { error } : { incident: true };
  }
  for (const unit of attackers) setUnitOrder(unit, { kind: 'attack', target }, append);
  return {};
}

function gatherResources(state, unit, site, aim, dt, limit = Infinity) {
  const { world } = state;
  const range = site.kind === 'tree' ? site.radius + unitClearance(unit.type) + 0.28 : site.kind === 'rock' ? 1.35 : 2.26;
  const reach = site.kind ? (point) => !world.navigation.intersects(point, site, 0, (shape) => shape.entity !== site)
    : (point) => world.navigation.clearShot(point, aim);
  if (!advanceUnit(state, unit, aim, dt, range, reach)) return 0;
  const amount = Math.min(site.surface, limit, dt * 2.8);
  unit.work = 'harvest';
  site.surface -= amount;
  state.resources[site.type] += amount;
  state.gathered[site.type] += amount;
  if (site.kind && site.surface === 0) {
    world.navigation.removeStructure(site);
    world.harvestedGatherables.push(site);
  }
  return amount;
}

function inPatrolArea(point, area) {
  if (point.x < area.minX || point.x > area.maxX || point.z < area.minZ || point.z > area.maxZ) return false;
  if (!area.corners) return true;
  let inside = false;
  for (let index = 0, previous = area.corners.length - 1; index < area.corners.length; previous = index++) {
    const a = area.corners[previous];
    const b = area.corners[index];
    if ((a.z > point.z) === (b.z > point.z)) continue;
    if (point.x < (b.x - a.x) * (point.z - a.z) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

function findPatrolResource(state, unit, { area, corners, blocked }) {
  const claimed = new Set(state.units.filter((other) => other !== unit)
    .map(({ order }) => order?.kind === 'harvest' ? order.deposit : order?.kind === 'harvestPatrol' ? order.target : null));
  let best;
  let nearest = Infinity;
  const available = (site) => site.surface > 0 && (blocked.get(site) ?? 0) <= state.time;
  const consider = (site) => {
    const gap = distance(unit, site);
    if (gap < nearest) { best = site; nearest = gap; }
  };
  let localResources = false;
  for (const sites of [state.world.gatherables, state.world.deposits]) {
    for (const site of sites) {
      if (!available(site) || !inPatrolArea(site, area)) continue;
      localResources = true;
      if (!claimed.has(site)) consider(site);
    }
  }
  if (localResources) return best;

  const margin = PATROL_SEARCH_MARGIN;
  for (const site of state.world.gatherables) {
    if (!available(site) || (site.kind !== 'tree' && site.kind !== 'rock') || claimed.has(site)
      || site.x < area.minX - margin || site.x > area.maxX + margin || site.z < area.minZ - margin || site.z > area.maxZ + margin) continue;
    if (corners.some((corner, index) => pointSegmentDistance(site, corner, corners[(index + 1) % corners.length]) <= margin)) consider(site);
  }
  return best;
}

function progressHarvestPatrol(state, unit, order, dt) {
  if (order.target?.surface === 0) {
    order.target = null;
    order.searchAt = state.time;
    unit.route = null;
  }
  if (!order.target && state.time >= order.searchAt) {
    order.target = findPatrolResource(state, unit, order) ?? null;
    order.searchAt = state.time + 1;
    if (order.target) unit.route = null;
  }
  if (order.target) {
    gatherResources(state, unit, order.target, order.target, dt);
    if (unit.route && !unit.route.reaches && !unit.route.points.length && !unit.work) {
      order.blocked.set(order.target, state.time + 9);
      order.target = null;
      unit.route = null;
    }
    return;
  }
  if (state.time < order.walkAt) return;
  const reachedCorner = advanceUnit(state, unit, order.corners[order.corner], dt, 0.75);
  const blockedCorner = unit.route && !unit.route.reaches && !unit.route.points.length;
  if (reachedCorner || blockedCorner) {
    if (blockedCorner) order.walkAt = state.time + 1;
    order.corner = (order.corner + 1) % order.corners.length;
    unit.route = null;
  }
}

const BOARDING_REACH = 5;
const LOADING_TIME = 60;
const ESCORT_PATIENCE = 60;
const UNLOAD_INTERVAL = 0.45;
const LANDING_SEARCH = 120;
const LANDING_TRIES = 6;

// Finds the beach nearest to a point: water where the ship can lie, with dry ground beside it that is open to vehicles.
// With `inland` set, troops must also be able to walk between the beach and that point.
export function findLanding(state, ship, point, inland = null, type = 'vanguard') {
  const { world } = state;
  const { navigation } = world;
  if (!world.hasWater) return null;
  const draft = unitClearance(ship.type);
  const afloat = (at) => canTravelAt(world, ship.type, at);
  const ashore = (at) => canTravelAt(world, type, at);
  const tried = [];
  for (let radius = 0; radius <= LANDING_SEARCH; radius += 2) {
    const count = Math.max(1, Math.ceil(radius * Math.PI));
    for (let index = 0; index < count; index++) {
      const angle = index / count * Math.PI * 2;
      const shore = { x: point.x + Math.cos(angle) * radius, z: point.z + Math.sin(angle) * radius };
      const depth = world.shoreDistance(shore.x, shore.z);
      if (depth < 0.7 || depth > 2.4 || !navigation.inBounds(shore) || navigation.intersects(shore, shore, 0.95)) continue;
      const slope = { x: world.shoreDistance(shore.x + 0.8, shore.z) - world.shoreDistance(shore.x - 0.8, shore.z),
        z: world.shoreDistance(shore.x, shore.z + 0.8) - world.shoreDistance(shore.x, shore.z - 0.8) };
      const steep = Math.hypot(slope.x, slope.z);
      if (steep < 0.1) continue;
      const reach = depth + draft * 0.9;
      const berth = { x: shore.x - slope.x / steep * reach, z: shore.z - slope.z / steep * reach };
      if (world.shoreDistance(berth.x, berth.z) > -draft * 0.6 || !navigation.inBounds(berth) || navigation.intersects(berth, shore, 0.3)
        || navigation.intersects(berth, berth, draft)) continue;
      if (tried.some((other) => distance(other, shore) < 9)) continue;
      tried.push(shore);
      if ((!inland || navigation.route(inland, shore, unitClearance(type), 1, ashore, null, null, false).reaches)
        && navigation.route(ship, berth, draft, 0.4, afloat, null, null, true).reaches) return { x: berth.x, z: berth.z, shore };
      if (tried.length >= LANDING_TRIES) return null;
    }
  }
  return null;
}

const widest = (units) => units.reduce((best, unit) => unitClearance(unit.type) > unitClearance(best) ? unit.type : best, units[0]?.type);

// Sends ground units to a transport, which sails to the nearest beach to pick them up.
export function orderBoard(state, units, ship, append = false) {
  if (!UNITS[ship?.type]?.hold || ship.health <= 0 || !state.units.includes(ship)) return { error: 'Choose a Troop Transport to board.' };
  const troops = units.filter((unit) => unit.health > 0 && isGround(unit) && state.units.includes(unit))
    .sort((a, b) => distance(a, ship) - distance(b, ship));
  if (!troops.length) return { error: 'Only ground units can board a transport.' };
  const boarding = (unit) => [unit.order, ...unit.queuedOrders].some((order) => order?.kind === 'board' && order.target === ship);
  let room = freeBerths(ship) - state.units.reduce((sum, unit) => sum + (boarding(unit) && !troops.includes(unit) ? berths(unit.type) : 0), 0);
  const party = troops.filter((unit) => berths(unit.type) <= room && (room -= berths(unit.type)) >= 0);
  if (!party.length) return { error: 'This transport is full.' };
  const pickup = !append && ship.order?.kind === 'load' ? ship.order : null;
  const landing = pickup ?? findLanding(state, ship, party[0], party[0], widest(party));
  if (!landing) return { error: 'There is no beach that both the transport and these units can reach.' };
  if (!pickup) setUnitOrder(ship, { kind: 'load', ...landing }, append);
  else pickup.until = undefined;
  for (const unit of party) {
    // Boarding counts as leaving, so troops may cross the land they stand in even after a ceasefire closes it.
    setUnitOrder(unit, { kind: 'board', target: ship, x: landing.shore.x, z: landing.shore.z,
      fromFaction: territoryOwner(state.world, unit) }, append);
  }
  return { count: party.length, left: troops.length - party.length };
}

// Lands everyone aboard at the beach nearest to a point. Troops then head for the point itself when it is on dry land.
export function orderUnload(state, ship, point = null, append = false, extra = {}) {
  if (!ship?.cargo?.length && !(append && ship?.order)) return 'This transport is empty.';
  const goal = point && !state.world.isWater(point.x, point.z) ? { x: point.x, z: point.z } : null;
  const landing = findLanding(state, ship, point ?? ship, goal, widest(ship.cargo) ?? 'vanguard');
  if (!landing) return point ? 'The transport cannot reach a beach near there.' : 'There is no beach nearby.';
  const owner = territoryOwner(state.world, landing.shore);
  if (owner && owner !== state.country && protectedBorder(state, owner) && ship.cargo.some(isMilitary)) {
    return `The border of ${state.factions.get(owner).name} is closed to your troops.`;
  }
  setUnitOrder(ship, { kind: 'unload', ...landing, goal, ...extra }, append);
  return null;
}

function boardShip(state, unit, order, dt) {
  const ship = order.target;
  if (ship.health <= 0 || berths(unit.type) > freeBerths(ship)
    || ![ship.order, ...ship.queuedOrders].some((item) => item?.kind === 'load')) return true;
  if (distance(unit, ship) > BOARDING_REACH || ship.order?.kind !== 'load' || distance(ship, ship.order) > 0.6) {
    advanceUnit(state, unit, order, dt, 0.9);
    return false;
  }
  // Boarding takes the unit off the map; whatever was aimed at it loses its target.
  Object.assign(unit, { aboard: ship.id, order: null, route: null, work: null, engaged: null, alarm: null, post: null });
  ship.cargo.push(unit);
  return false;
}

function unloadShip(state, ship, order, dt) {
  if (!ship.cargo.length || (order.landed && !state.diplomacy.canAttack(state.country, order.landed))) return true;
  if (awaitingEscort(state, ship, order)) { order.held = (order.held ?? 0) + dt; return false; }
  if (!advanceUnit(state, ship, order, dt, 0.4)) return false;
  if (state.time < (order.next ?? 0)) return false;
  order.next = state.time + UNLOAD_INTERVAL;
  order.until ??= state.time + LOADING_TIME;
  const [unit] = ship.cargo;
  const spot = landingSpot(state, ship, unit.type, order.shore);
  if (!spot) {
    if (state.time < order.until) return false;
    log(state, 'The landing beach is blocked. Choose another place to unload.');
    return true;
  }
  ship.cargo.shift();
  delete unit.aboard;
  Object.assign(unit, spot, { heading: Math.atan2(spot.x - ship.x, spot.z - ship.z) });
  if (order.landed) unit.landed = order.landed;
  else delete unit.landed;
  state.units.push(unit);
  if (order.goal) {
    const owner = territoryOwner(state.world, order.goal);
    const hostile = isMilitary(unit) && owner && owner !== state.country && state.diplomacy.canAttack(state.country, owner);
    // Spread out around the goal instead of crowding onto one spot.
    order.landedCount = (order.landedCount ?? 0) + 1;
    const spread = 1.7 * Math.sqrt(order.landedCount - 1);
    const place = { x: order.goal.x + Math.cos(order.landedCount * 2.4) * spread, z: order.goal.z + Math.sin(order.landedCount * 2.4) * spread };
    const open = canTravelAt(state.world, unit.type, place) && state.world.navigation.clearLine(order.goal, place, unitClearance(unit.type));
    setUnitOrder(unit, { kind: hostile ? 'attackMove' : 'move', ...(open ? place : order.goal) });
  } else {
    // Clear the beach for whoever is next.
    const away = { x: spot.x + (spot.x - ship.x) * 0.8, z: spot.z + (spot.z - ship.z) * 0.8 };
    if (canTravelAt(state.world, unit.type, away) && state.world.navigation.clearLine(spot, away, unitClearance(unit.type))) setUnitOrder(unit, { kind: 'move', ...away });
  }
  if (!ship.cargo.length) log(state, 'Transport unloaded.');
  return !ship.cargo.length;
}

// A convoy lets its warships go first, but does not wait for them forever.
function awaitingEscort(state, ship, order) {
  const left = distance(ship, order);
  if (!order.landed || left < 14 || order.held > ESCORT_PATIENCE) return false;
  const escorts = state.units.filter((unit) => unit.order?.escort === order.landed && unit.health > 0);
  return escorts.length > 0 && Math.min(...escorts.map((unit) => distance(unit, order))) > left - 7;
}

function landingSpot(state, ship, type, shore) {
  const { world } = state;
  const clearance = unitClearance(type);
  const radius = unitHitRadius(type);
  const neighbors = nearbyUnits(state, shore, 8, ship);
  for (let ring = 0; ring <= 4.5; ring += 0.9) {
    const count = Math.max(1, Math.round(ring * 7));
    for (let index = 0; index < count; index++) {
      const angle = index / count * Math.PI * 2;
      const point = { x: shore.x + Math.cos(angle) * ring, z: shore.z + Math.sin(angle) * ring };
      if (world.shoreDistance(point.x, point.z) < 0.5 || !world.navigation.inBounds(point)
        || !world.navigation.clearLine(shore, point, clearance) || unitInPath(neighbors, point, point, radius)) continue;
      return point;
    }
  }
  return null;
}

function progressOrder(state, unit, order, dt) {
  switch (order.kind) {
    case 'move':
    case 'withdraw':
      return !canTravelAt(state.world, unit.type, order)
        || advanceUnit(state, unit, order, dt, order.kind === 'withdraw' ? 0 : 0.06);
    case 'harvest': {
      const { deposit } = order;
      if (deposit.surface > 0 && order.remaining > 0) {
        order.remaining -= gatherResources(state, unit, deposit, deposit.kind ? deposit : order, dt, order.remaining);
      }
      return deposit.surface <= 0 || order.remaining <= 0;
    }
    case 'harvestPatrol':
      progressHarvestPatrol(state, unit, order, dt);
      return false;
    case 'build': {
      const building = order.building;
      if (building.progress === 1) return true;
      if (!hasConstructionAccess(state, building)) return false;
      if (!approachConstruction(state, unit, building, dt, order)) return false;
      return construct(state, unit, building, dt);
    }
    case 'repair': {
      const { building } = order;
      const maximum = maxBuildingHealth(building);
      if (building.health < maximum && (building.citadel ? approachConstruction(state, unit, building, dt, order)
        : advanceUnit(state, unit, building, dt, constructionReach(building), undefined, order))) {
        unit.work = 'repair';
        building.health = Math.min(maximum, building.health + dt * 12);
      }
      return building.health === maximum;
    }
    case 'attack': {
      const weapon = UNITS[unit.type].combat;
      if (!weapon || !mayEngage(state, order.target) || !canHit(weapon, order.target)) return true;
      // Rival troops deal with whoever stands in their way instead of marching past them under fire.
      if (state.controller === 'ai' && order.target.factionId && !order.strike && engageNearby(state, unit, dt, order, null)) return false;
      const aim = weaponTarget(unit, order.target);
      if (isAir(unit)) flyAttack(state, unit, aim, dt, order);
      else if (distance(unit, aim) > weapon.range - 0.04 || !canFireAt(state, unit, order.target, aim)) {
        advanceUnit(state, unit, aim, dt, weapon.range - 0.04, (point) => state.world.navigation.clearShot(point, order.target, aim));
      }
      return false;
    }
    case 'attackMove': {
      if (engageNearby(state, unit, dt, order, null)) return false;
      if (!advanceUnit(state, unit, order, dt, 0.06)) return false;
      if (!order.loop) return true;
      // Patrols walk back and forth between the two ends of the route.
      const { x, z } = order;
      Object.assign(order, order.loop);
      order.loop = { x, z };
      unit.route = null;
      return false;
    }
    case 'hold':
      return false;
    case 'board':
      return boardShip(state, unit, order, dt);
    case 'load': {
      if (!advanceUnit(state, unit, order, dt, 0.4)) return false;
      const waiting = state.units.some((other) => other.health > 0 && [other.order, ...other.queuedOrders]
        .some((item) => item?.kind === 'board' && item.target === unit));
      order.until ??= state.time + LOADING_TIME;
      return !waiting || state.time >= order.until;
    }
    case 'unload':
      return unloadShip(state, unit, order, dt);
    case 'capture': {
      const relay = order.target;
      if (relay.owner || unit.type !== 'rover') return true;
      if (!advanceUnit(state, unit, relay, dt, 1.5, undefined, order)) return false;
      unit.work = 'capture';
      order.remaining -= dt;
      if (order.remaining > 1e-8) return false;
      relay.owner = state.country;
      relay.raid = 0;
      log(state, `${relay.name} captured. It now supplies metal and energy.`);
      return true;
    }
    default:
      return false;
  }
}

function construct(state, unit, building, dt) {
  const blueprint = isBlueprint(building);
  const shapes = blueprint ? buildingFootprints(building) : null;
  if (blueprint && building.trees) {
    // Any builder that arrives while trees still stand in the footprint clears them first.
    const standing = building.trees.filter((tree) => tree.surface > 0);
    if (standing.length) {
      const tree = standing.sort((a, b) => distance(a, unit) - distance(b, unit))[0];
      const rest = [unit.order, ...unit.queuedOrders];
      setUnitOrder(unit, clearTreeOrder(tree));
      unit.queuedOrders.push(...rest);
      return false;
    }
    building.trees = undefined;
  }
  if (blueprint) {
    building.blockedFootprint = !building.citadel && shapes.some((shape) => unitsInFootprint(state, shape));
    if (building.blockedFootprint) return false;
    if (building.fundingRetryAt > state.time) return false;
    const crew = state.units.filter((worker) => {
      const task = worker.health > 0 && unitTask(worker);
      return task?.kind === 'build' && task.building === building;
    });
    building.materialShortage = constructionFunding(state, building.type, building, crew);
    if (building.materialShortage) {
      building.fundingRetryAt = state.time + 0.5;
      return false;
    }
  }
  const remaining = 1 - building.progress;
  let work = Math.min(remaining, dt / buildDuration(state, building.type, building));
  const cost = Object.entries(BUILDINGS[building.type].cost);
  building.materialShortage = undefined;
  if (building.paidProgress !== undefined) {
    for (const [resource, amount] of cost) {
      const affordableWork = state.resources[resource] / amount;
      if (affordableWork >= work) continue;
      work = affordableWork;
      building.materialShortage = resource;
    }
    if (work <= 0) return false;
    const charged = remaining - work < 1e-10 ? remaining : work;
    for (const [resource, amount] of cost) state.resources[resource] = Math.max(0, state.resources[resource] - charged * amount);
    building.paidProgress = Math.min(1, building.paidProgress + charged);
  }
  if (work <= 0) return false;
  if (blueprint) {
    if (building.citadel) gradeCitadelSite(state, building);
    building.health = maxBuildingHealth(building);
    state.world.navigation.addStructure(building, building.citadel ? [...building.citadel.walls, ...building.citadel.stairShapes] : shapes);
  }
  unit.work = 'build';
  building.progress = remaining - work < 1e-10 ? 1 : building.progress + work;
  if (building.progress === 1) {
    if (building.citadel) {
      const { world } = state;
      world.citadels.add(building);
      world.navigation.revision++;
      world.navigation.openings++;
    }
    log(state, `${BUILDINGS[building.type].name} online.`);
  }
  return building.progress === 1;
}

function progressRoverAssist(state, unit, order, dt) {
  const leader = assistLeader(unit, order.target);
  const task = leader?.order;
  if (!leader || (!task && unit.queuedOrders.length)) {
    finishUnitOrder(unit);
    return;
  }
  const patrolResource = task?.kind === 'harvestPatrol' && task.target?.surface > 0 ? task.target : null;
  const shareTask = ['build', 'repair', 'harvest', 'capture'].includes(task?.kind);
  const destination = patrolResource ?? (shareTask ? orderDestination(task) : leader);
  if (order.destination !== destination) {
    order.destination = destination;
    unit.route = null;
  }
  if (patrolResource) gatherResources(state, unit, patrolResource, patrolResource, dt);
  else if (!shareTask) advanceUnit(state, unit, leader, dt, 2.15);
  else if (progressOrder(state, unit, task, dt)) finishUnitOrder(leader);
}

// True when a unit may chase a target to this spot without straying across a border it has no business crossing.
function mayPursue(state, point) {
  const owner = territoryOwner(state.world, point);
  return !owner || owner === state.country || state.diplomacy.canAttack(state.country, owner);
}

function enemyTargets(state) {
  return state.diplomacy.wars(state.country).flatMap((pair) => {
    const enemy = state.factions.get(pair.factions.find((id) => id !== state.country));
    return enemy.defeat ? [] : [...enemy.units, ...enemy.buildings.filter((building) => building.type !== 'wall' && !isBlueprint(building))];
  });
}

// Lower is better: near threats first, then wounded ones, with siege guns preferring structures.
function targetPriority(state, unit, weapon, target) {
  const structure = target.progress !== undefined;
  const armed = structure ? BUILDINGS[target.type].combat : target.factionId ? isMilitary(target) || target.cargo?.length : target.kind !== 'hive';
  let score = distance(unit, weaponTarget(unit, target)) / weapon.range;
  score += armed ? structure ? 0.35 : 0 : structure ? 1.5 : 0.9;
  if (structure && weapon.siege) score -= 1.6;
  // Whoever is patching up a fallen Command goes first, or the fight for it never ends.
  if (!structure && target.type === 'rover' && target.work === 'repair' && target.order?.building?.type === 'command'
    && target.order.building.health < maxBuildingHealth(target.order.building) * 0.15) score -= 3;
  const maximum = structure ? maxBuildingHealth(target) : UNITS[target.type]?.health ?? target.maxHealth ?? target.health;
  score += 0.35 * target.health / maximum;
  // Sticking with the current target avoids flickering between equals.
  return unit.engaged === target ? score - 0.2 : score;
}

// Finds and closes with a nearby enemy. Weapons fire on their own in progressCombat; this only moves the unit.
function engageNearby(state, unit, dt, order, leash) {
  const weapon = UNITS[unit.type].combat;
  if (!weapon) return false;
  const post = leash?.post;
  const allowed = (target) => mayEngage(state, target) && canHit(weapon, target) && mayPursue(state, target)
    && (!post || distance(post, target) <= leash.reach + weapon.range);
  if (!(unit.scanAt > state.time)) {
    unit.scanAt = state.time + SCAN_INTERVAL + (unit.id % 5) * 0.02;
    // Aircraft go after anything they can see; troops only what is close.
    const reach = Math.max(weapon.range + 4, isAir(unit) ? UNITS[unit.type].vision : 0);
    const nearby = [...enemyTargets(state), ...state.hostiles].filter((target) => target.health > 0
      && distance(unit, weaponTarget(unit, target)) < reach && allowed(target));
    unit.engaged = nearby.length ? nearby.reduce((best, target) =>
      targetPriority(state, unit, weapon, target) < targetPriority(state, unit, weapon, best) ? target : best) : null;
    if (!unit.engaged && unit.alarm && state.time - unit.alarm.time < 5 && allowed(unit.alarm.source)) unit.engaged = unit.alarm.source;
  }
  const target = unit.engaged;
  if (!target || !allowed(target)) { unit.engaged = null; return false; }
  const aim = weaponTarget(unit, target);
  if (isAir(unit)) flyAttack(state, unit, aim, dt, order);
  else if (distance(unit, aim) > weapon.range - 0.04 || !canFireAt(state, unit, target, aim)) {
    if (post && distance(post, unit) > leash.reach) { unit.engaged = null; return false; }
    advanceUnit(state, unit, aim, dt, weapon.range - 0.04, (point) => state.world.navigation.clearShot(point, target, aim), order);
    // An unreachable target must not pin the unit in place.
    if (unit.route && !unit.route.reaches && !unit.route.points.length) { unit.engaged = null; unit.scanAt = state.time + 2; return false; }
  }
  return true;
}

// Idle troops defend their ground: they close with intruders, then walk back to where they were posted.
function standGuard(state, unit, dt) {
  const post = unit.post;
  const reach = isAir(unit) ? AIR_LEASH : unit.alarm && state.time - unit.alarm.time < 5 ? ALARM_LEASH : GUARD_LEASH;
  const guarding = { kind: 'guard' };
  if (unit.wallPosition) return;
  if (engageNearby(state, unit, dt, guarding, { post: post ?? unit, reach })) {
    unit.post ??= { x: unit.x, z: unit.z };
    return;
  }
  if (post && advanceUnit(state, unit, post, dt, 0.3, undefined, guarding)) unit.post = null;
}

// Sends troops toward a point, engaging anything hostile on the way. With patrol set they keep walking back and forth.
export function orderAttackMove(state, units, slots, { append = false, patrol = false } = {}) {
  const troops = units.filter((unit) => unit.health > 0 && isMilitary(unit));
  if (!troops.length) return 'Select military units first.';
  const pace = Math.min(...troops.map((unit) => UNITS[unit.type].speed));
  for (const unit of troops) {
    const { x, z } = slots.get?.(unit) ?? slots;
    if (!canTravelAt(state.world, unit.type, { x, z })) continue;
    setUnitOrder(unit, { kind: 'attackMove', x, z, pace: troops.length > 1 ? pace : undefined,
      loop: patrol ? { x: unit.x, z: unit.z } : null }, append);
  }
  return null;
}

export function orderHold(units, hold = true) {
  for (const unit of units) {
    setUnitOrder(unit, hold && isMilitary(unit) ? { kind: 'hold' } : null);
    unit.engaged = null;
  }
}

const FORMATION_RANK = { vanguard: 0, sentinel: 0, gunboat: 0, infantry: 1, skirmisher: 1, frigate: 2, siege: 2 };

// Ranks a group facing its direction of travel: armour in front, guns behind, unarmed units at the back.
export function formationSlots(units, point) {
  const slots = new Map();
  if (units.length === 1) return slots.set(units[0], { x: point.x, z: point.z });
  const centre = { x: units.reduce((sum, unit) => sum + unit.x, 0) / units.length, z: units.reduce((sum, unit) => sum + unit.z, 0) / units.length };
  const gap = distance(centre, point);
  const forward = gap > 0.5 ? { x: (point.x - centre.x) / gap, z: (point.z - centre.z) / gap } : { x: 0, z: 1 };
  const across = { x: -forward.z, z: forward.x };
  const side = (unit) => (unit.x - centre.x) * across.x + (unit.z - centre.z) * across.z;
  const rank = (unit) => FORMATION_RANK[unit.type] ?? 3;
  const spacing = Math.max(0.92, ...units.map((unit) => isAir(unit) ? UNITS[unit.type].radius * 2.4 : unitHitRadius(unit.type) * 2 + 0.13));
  const width = Math.min(units.length, Math.max(3, Math.ceil(Math.sqrt(units.length * 2))));
  const ordered = [...units].sort((a, b) => rank(a) - rank(b) || side(a) - side(b));
  const depth = Math.ceil(units.length / width);
  for (let row = 0; row < depth; row++) {
    const members = ordered.slice(row * width, (row + 1) * width).sort((a, b) => side(a) - side(b));
    const back = ((depth - 1) / 2 - row) * spacing;
    members.forEach((unit, column) => {
      const lateral = (column - (members.length - 1) / 2) * spacing;
      slots.set(unit, {
        x: clamp(point.x + forward.x * back + across.x * lateral, MAP_MIN_X + 0.1, MAP_MAX_X - 0.1),
        z: clamp(point.z + forward.z * back + across.z * lateral, MAP_MIN_Z + 0.1, MAP_MAX_Z - 0.1),
      });
    });
  }
  return slots;
}

function progressOrders(state, dt) {
  const assistants = [];
  for (const unit of state.units) {
    if (isMilitary(unit)) trackMilitaryTerritory(state, unit, unit.order);
    unit.work = null;
    const order = unit.order;
    if (!order) {
      if (isMilitary(unit) && unit.health > 0) standGuard(state, unit, dt);
      continue;
    }
    unit.post = null;
    if (order.kind === 'assist') assistants.push(unit);
    else if (progressOrder(state, unit, order, dt) && unit.order === order) finishUnitOrder(unit);
  }
  for (const unit of assistants) progressRoverAssist(state, unit, unit.order, dt);
  spreadAircraft(state, dt);
  if (state.units.some((unit) => unit.aboard)) state.units = state.units.filter((unit) => !unit.aboard);
}

function mayEngage(state, target) {
  if (!(target?.health > 0) || target.aboard) return false;
  return target.factionId ? state.diplomacy.canAttack(state.country, target.factionId) : state.hostiles.includes(target);
}

function leaveUnitRemains(state, unit) {
  state.world.unitRemains.push({ type: unit.type ?? unit.kind, factionId: unit.factionId,
    ...combatPosition(unit), heading: unit.heading ?? 0, expiresAt: state.time + UNIT_REMAINS_LIFETIME });
}

function checkDefeat(colony) {
  const command = colony.buildings[0];
  if (colony.defeat || command.health > 0 || [...colony.units, ...carriedUnits(colony)].some((unit) => unit.type === 'rover' && unit.health > 0)) return;
  colony.defeat = { time: colony.time, by: command.disabledBy ?? null };
  colony.lastAction = 'Defeated';
  const { world, country } = colony;
  world.defeatedFactions.add(country);
  colony.diplomacy.endForDefeat(country);
  colony.units = colony.units.filter((unit) => {
    if (unit.health <= 0) {
      leaveUnitRemains(colony, unit);
      return false;
    }
    setUnitOrder(unit, null);
    return true;
  });
  for (const site of colony.buildings.filter(isBlueprint)) discardBuilding(colony, site);
  for (const relay of world.outposts) if (relay.owner === country) relay.owner = null;
  world.territoryMap = createTerritoryMap(world);
  log(colony, 'Colony defeated. Command is disabled and no Construction Rovers remain.');
  const victor = colony.factions.get(colony.defeat.by);
  if (victor) log(victor, `${colony.name} has been defeated. Your forces have stood down.`);
  for (const other of colony.factions.values()) {
    if (other !== colony && other !== victor && other.knownFactions.has(colony.country)) {
      log(other, `News: ${colony.name} has fallen${victor ? ` to ${victor.name}` : ''}.`);
    }
  }
}

export const STRUCTURE_SMALL_ARMS_FACTOR = 0.35;
const COMMAND_DOWN_INTERVAL = 45;

function absorbCitadelFire(state, attacker, target, aim, weapon) {
  const { world } = state;
  let closest;
  // Bombs fall from above, so an aircraft over the Citadel still has its shield in the way.
  const origin = isAir(attacker) ? { x: aim.x - Math.sin(attacker.heading) * 90, z: aim.z - Math.cos(attacker.heading) * 90 } : attacker;
  for (const building of world.citadels) {
    const shield = building.shield;
    if (!shield?.powered || shield.health <= 0 || building.health <= 0 || building.factionId === attacker.factionId) continue;
    const entry = citadelShieldEntry(origin, aim, building.citadel);
    if (entry && (!closest || entry.fraction < closest.entry.fraction)) closest = { building, shield, entry };
  }
  if (!closest) return null;
  const { building, shield, entry: { x, z, fraction } } = closest;
  const absorbed = Math.min(shield.health, weapon.damage);
  shield.health -= absorbed;
  shield.hitAt = state.time;
  const towerPad = ['tower', 'bastion'].includes(attacker.type) && citadelAt(world, attacker) ? CITADEL_TOWER_PAD : 0;
  const muzzle = citadelSurface(world, attacker) + towerPad + (attacker.progress === undefined ? 0.79 : 1.43);
  const targetHeight = citadelSurface(world, combatPosition(target, aim)) + 0.48;
  const height = clamp(muzzle + (targetHeight - muzzle) * fraction,
    building.baseHeight + CITADEL_SHIELD_BASE, building.baseHeight + CITADEL_SHIELD_WALL_TOP);
  shield.impacts.push({ x, z, height, time: state.time + (weapon.shell ?? 0) });
  if (shield.impacts.length > 12) shield.impacts.shift();
  reportUnderAttack(state, attacker, building.factionId);
  return { building, point: { x, z, height }, remaining: weapon.damage - absorbed };
}

function reportUnderAttack(state, attacker, victimId) {
  const victim = state.factions.get(victimId);
  if (victim) {
    victim.lastAttackedAt = state.time;
    victim.lastAttackSource = { x: attacker.x, z: attacker.z };
  }
}

function applyCombatDamage(state, attacker, target, amount) {
  // Structures are armoured: small arms barely scratch them, while shell-firing siege units hit in full.
  const structure = target.progress !== undefined || target.kind === 'hive';
  const smallArms = !(UNITS[attacker.type] ?? BUILDINGS[attacker.type])?.combat?.shell;
  const armor = target.progress === undefined && target.factionId ? unitArmor(state.factions.get(target.factionId), target) : 1;
  target.health -= (structure && smallArms ? amount * STRUCTURE_SMALL_ARMS_FACTOR : amount) * armor;
  target.hurtAt = state.time;
  if (target.progress === undefined) target.alarm = { source: attacker, time: state.time };
  reportUnderAttack(state, attacker, target.factionId);
}

function researchBonus(state, field) {
  let bonus = 0;
  for (const id of state.research) bonus += RESEARCH[id][field] ?? 0;
  return bonus;
}

export function unitDamage(state, unit) {
  const base = (UNITS[unit.type] ?? BUILDINGS[unit.type]).combat.damage;
  return UNITS[unit.type] ? base * RANKS[unit.rank ?? 0].damage * (1 + researchBonus(state, 'damage')) : base;
}

export function unitArmor(state, unit) {
  return isMilitary(unit) ? RANKS[unit.rank ?? 0].armor * (1 - researchBonus(state, 'armor')) : 1;
}

// Some weapons are made for certain targets. Wildlife and most structures take the plain damage.
export function matchup(attacker, target) {
  const versus = (UNITS[attacker.type] ?? BUILDINGS[attacker.type])?.combat?.versus;
  if (!versus) return 1;
  if (!UNITS[target.type]) return versus[target.type] ?? 1;
  return versus[target.type] ?? (isAir(target) ? versus.air : null) ?? versus.units ?? 1;
}

function creditKill(state, attacker, target) {
  const structure = target.progress !== undefined;
  if (structure) state.stats.razed++;
  else state.stats.kills++;
  if (!UNITS[attacker.type]) return;
  attacker.kills = (attacker.kills ?? 0) + 1;
  attacker.experience = (attacker.experience ?? 0) + (structure ? 120 : UNITS[target.type]?.health ?? target.maxHealth ?? 100);
  while (attacker.rank < HEROIC_RANK && attacker.experience >= RANKS[attacker.rank + 1].experience) {
    attacker.rank++;
    attacker.promotedAt = state.time;
    const maximum = UNITS[attacker.type].health;
    attacker.health = Math.min(maximum, attacker.health + maximum * 0.3);
    log(state, `${UNITS[attacker.type].name} promoted to ${RANKS[attacker.rank].name}.`);
  }
}

// Heavy shells also catch everything hostile standing close to the impact.
function applySplash(state, attacker, target, hit, weapon, candidates) {
  for (const other of candidates) {
    if (other === target || other.health <= 0 || other.progress !== undefined || !canHit(weapon, other) || distance(other, hit) > weapon.splash) continue;
    applyCombatDamage(state, attacker, other, unitDamage(state, attacker) * matchup(attacker, other) * 0.45);
    if (other.health <= 0) { creditKill(state, attacker, other); reportCombatLoss(state, other); }
  }
}

function selfRepair(state, dt) {
  const nanofabric = state.research.has('fieldRepair');
  const airfields = state.buildings.filter((building) => building.type === 'airfield' && building.progress === 1 && building.health > 0);
  for (const unit of state.units) {
    const maximum = UNITS[unit.type].health;
    const serviced = isAir(unit) && airfields.some((airfield) => distance(airfield, unit) < AIRFIELD_SERVICE.radius);
    if (unit.health <= 0 || unit.health >= maximum || !(nanofabric || serviced || unit.rank === HEROIC_RANK)) continue;
    if (state.time - Math.max(unit.hurtAt ?? -Infinity, unit.fired ?? -Infinity) < (serviced ? AIRFIELD_SERVICE.delay : FIELD_REPAIR_DELAY)) continue;
    unit.health = Math.min(maximum, unit.health + maximum * (serviced ? AIRFIELD_SERVICE.rate : FIELD_REPAIR_RATE) * dt);
  }
}

// Everyone aboard goes down with the ship.
function sinkCargo(state, victim, ship) {
  const lost = ship.cargo.splice(0);
  for (const unit of lost) unit.health = 0;
  victim.stats.losses += lost.length;
  if (state) state.stats.kills += lost.length;
  log(victim, `${lost.length} unit${lost.length === 1 ? '' : 's'} went down with the ${UNITS[ship.type].name}.`);
}

function reportCombatLoss(state, target) {
  target.health = 0;
  if (!target.factionId) {
    if (target.kind === 'hive') {
      destroyHive(state, target);
      return;
    }
    leaveUnitRemains(state, target);
    log(state, 'Hostile reptile defeated.');
    return;
  }
  const victim = state.factions.get(target.factionId);
  const building = target.progress !== undefined;
  victim.stats[building ? 'structuresLost' : 'losses']++;
  if (target.cargo?.length) sinkCargo(state, victim, target);
  if (building || isMilitary(target)) state.diplomacy.reportLoss(state.country, victim.country, building);
  const name = (UNITS[target.type] ?? BUILDINGS[target.type]).name;
  const outcome = target.type === 'command' ? 'disabled' : 'destroyed';
  log(state, `${victim.name} lost a ${name} in battle.`);
  log(victim, `${name} ${outcome} by ${state.name}.`);
  if (target.type === 'command') target.disabledBy = state.country;
  if (building && target.type !== 'command') discardBuilding(victim, target);
  if (target.type === 'command' || target.type === 'rover') checkDefeat(victim);
}

function weaponTarget(source, target) {
  return target.citadel ? nearestCitadelEdge(source, target.citadel.walls).point : target;
}

function combatPosition(entity, point = entity) {
  const position = { x: point.x, z: point.z };
  if (entity.wallPosition) position.wallPosition = { ...entity.wallPosition };
  if (isAir(entity)) position.air = true;
  return position;
}

function canFireAt(state, source, target, aim = weaponTarget(source, target)) {
  // Fixed guns of a fighter only fire ahead; everything else in the air has a free line of fire.
  if (UNITS[source.type]?.turnRate && !UNITS[source.type].combat.shell) {
    return Math.abs(turnBetween(source.heading, Math.atan2(aim.x - source.x, aim.z - source.z))) < 1.1;
  }
  if (isAir(source) || isAir(target)) return true;
  const raised = onCitadelWall(source) ?? onCitadelWall(target) ?? (['tower', 'bastion'].includes(source.type)
    ? citadelAt(state.world, source) : null);
  return state.world.navigation.clearShot(source, target, aim, raised);
}

function progressCombat(state, dt, shots) {
  const opponents = state.diplomacy.wars(state.country).map((pair) =>
    state.factions.get(pair.factions.find((id) => id !== state.country)));
  const candidates = [...opponents.flatMap((enemy) => [...enemy.units, ...enemy.buildings.filter((building) => building.type !== 'wall')]),
    ...state.hostiles];
  for (const defender of [...state.units, ...state.buildings]) {
    const weapon = (UNITS[defender.type] ?? BUILDINGS[defender.type]).combat;
    if (!weapon || defender.health <= 0 || (defender.progress ?? 1) < 1) continue;
    defender.cooldown = (defender.cooldown ?? 0) - dt;
    if (defender.cooldown > 0) continue;
    const orderedTarget = defender.order?.kind === 'attack' ? defender.order.target : null;
    const inRange = (enemy) => enemy.health > 0 && canHit(weapon, enemy) && !state.world.defeatedFactions.has(enemy.factionId)
      && distance(defender, weaponTarget(defender, enemy)) < weapon.range && canFireAt(state, defender, enemy);
    let target = mayEngage(state, orderedTarget) && inRange(orderedTarget) ? orderedTarget : null;
    if (!target) {
      let best = Infinity;
      for (const enemy of candidates) {
        // A quick distance check first: line-of-fire tests are far more expensive.
        if (enemy.health <= 0 || !canHit(weapon, enemy) || !enemy.citadel && distanceSquared(defender, enemy) >= weapon.range ** 2) continue;
        const score = targetPriority(state, defender, weapon, enemy);
        if (score < best && inRange(enemy)) { best = score; target = enemy; }
      }
    }
    if (!target) continue;
    const aimPoint = weaponTarget(defender, target);
    const power = unitDamage(state, defender);
    const shield = absorbCitadelFire(state, defender, target, aimPoint, { ...weapon, damage: power });
    const hit = shield?.point ?? combatPosition(target, aimPoint);
    const damage = shield?.remaining ?? power;
    if (damage > 0) applyCombatDamage(state, defender, target, damage * matchup(defender, target));
    if (weapon.splash && !shield) applySplash(state, defender, target, hit, weapon, candidates);
    shots?.push({ weapon: defender.type, source: { x: defender.x, z: defender.z, factionId: defender.factionId },
      impact: { x: hit.x, z: hit.z, factionId: shield?.building.factionId ?? target.factionId, destroyed: target.health <= 0 } });
    const aim = Math.atan2(aimPoint.x - defender.x, aimPoint.z - defender.z);
    if (weapon.shell) {
      defender.aim = aim;
      state.world.shells.push({ type: defender.type, factionId: defender.factionId, aim,
        from: combatPosition(defender), to: hit,
        fired: state.time, duration: weapon.shell });
    } else if (!UNITS[defender.type]?.turnRate) defender.heading = aim;
    defender.cooldown = weapon.cooldown;
    defender.fired = state.time;
    defender.shotTarget = hit;
    if (target.health > 0) continue;
    // A Command that is shot down again moments after a rover got it running does not count twice.
    const repeat = target.type === 'command' && state.time - (target.downAt ?? -Infinity) < COMMAND_DOWN_INTERVAL;
    if (target.type === 'command') target.downAt = state.time;
    if (repeat) { target.health = 0; checkDefeat(state.factions.get(target.factionId)); continue; }
    creditKill(state, defender, target);
    reportCombatLoss(state, target);
  }
}

function progressWildlife(state, dt) {
  const { world } = state;
  const targets = [...state.factions.values()].filter((colony) => !colony.defeat)
    .flatMap((colony) => [...colony.units.filter((unit) => !isAir(unit)), ...colony.buildings.filter((building) => building.type !== 'command' && building.type !== 'wall')]);
  // Hive spawns leave remains when they die; drop the dead ones so the list does not grow all game.
  for (let index = state.hostiles.length - 1; index >= 0; index--) {
    if (state.hostiles[index].hiveId && state.hostiles[index].health <= 0) state.hostiles.splice(index, 1);
  }
  for (const enemy of [...state.hostiles]) {
    if (enemy.health <= 0) continue;
    if (enemy.kind === 'hive') { advanceHive(state, enemy); continue; }
    enemy.cooldown -= dt;
    if (enemy.raid) { advanceRaider(state, enemy, dt); continue; }
    const allowed = (point) => distance(enemy.den, point) <= enemy.leash
      && world.settlementHomes.every((home) => distance(home, point) >= LANDING_CLEARANCE);
    const target = targets.find((item) => item.health > 0 && distance(item, enemy) < 9 && allowed(item)
      && world.navigation.clearShot(enemy, item));
    const clearance = enemy.kind === 'ancient' ? 0.9 : 0.66;
    const angle = enemy.phase + state.time * 0.13;
    const roam = { x: enemy.den.x + Math.cos(angle) * 8, z: enemy.den.z + Math.sin(angle) * 8 };
    const patrol = world.navigation.clearLine(enemy.den, roam, clearance, (point) => !world.isWater(point.x, point.z)
      && allowed(point)) ? roam : enemy.den;
    const range = target?.progress !== undefined ? buildingFootprint(target).radius + clearance + 0.3 : 1.75;
    const reached = travelEntity(world, enemy, target ?? patrol, dt, state.time,
      target ? enemy.speed : enemy.speed * 0.52, clearance, target ? range : 0.8, allowed,
      target ? (point) => world.navigation.clearShot(point, target) : null);
    if (target && reached && enemy.cooldown <= 0) {
      applyCombatDamage(state, enemy, target, enemy.damage);
      enemy.heading = Math.atan2(target.x - enemy.x, target.z - enemy.z);
      enemy.cooldown = 1.45;
      if (target.health <= 0) {
        target.health = 0;
        log(state.factions.get(target.factionId), target.progress === undefined ? `${UNITS[target.type].name} lost beyond the perimeter.` : `${BUILDINGS[target.type].name} disabled. Send a rover to repair it.`);
      }
    }
  }
}

// --- Alien hives -----------------------------------------------------------------------------
// One tuning block for the neutral aliens. Times are game seconds.
export const ALIENS = Object.freeze({
  scoutAt: 300,            // a lone scout looks over the colony at 5 minutes
  firstRaidAt: 420,        // the first raid leaves the brood hive at 7 minutes
  raidInterval: 180,       // then one raid every 3 minutes
  firstRaidSize: 2,        // 2, 2, 3, 3, 4, 5, 5, 6 ... creatures
  raidGrowth: 0.6,         // extra creatures per raid
  maxRaidSize: 10,
  ancientsFromRaid: 3,     // heavier ancients join from the third raid (one per three creatures)
  guards: Object.freeze({ brood: 4, nest: 3 }),
  guardRespawn: 70,
  guardLeash: 16,
});
const HIVE_RADIUS = 2.1;
const HIVE_SPIT = { range: 9, damage: 22, cooldown: 1.2 };
const CREATURES = {
  reptile: { health: 155, speed: 3.4, damage: 15 },
  ancient: { health: 245, speed: 2.45, damage: 24 },
};
const COMPASS = ['east', 'north-east', 'north', 'north-west', 'west', 'south-west', 'south', 'south-east'];
const compass = (from, to) => {
  const angle = Math.atan2(-(to.z - from.z), to.x - from.x);
  return COMPASS[((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8];
};

function spawnCreature(state, hive, kind, extra = {}) {
  const angle = hive.heading + hive.spawned * 2.39996;
  const x = hive.x + Math.cos(angle) * (HIVE_RADIUS + 1.2);
  const z = hive.z + Math.sin(angle) * (HIVE_RADIUS + 1.2);
  const stats = CREATURES[kind];
  const creature = { id: `${hive.id}-${hive.spawned++}`, kind, hiveId: hive.id, x, z, den: { x: hive.x, z: hive.z },
    phase: angle, heading: angle, health: stats.health, maxHealth: stats.health, speed: stats.speed, damage: stats.damage,
    cooldown: 0, leash: ALIENS.guardLeash, ...extra };
  state.hostiles.push(creature);
  return creature;
}

function advanceHive(state, hive) {
  const { time } = state;
  spitAtAircraft(state, hive);
  const guards = state.hostiles.filter((creature) => creature.hiveId === hive.id && creature.health > 0 && !creature.raid);
  hive.nextGuard ??= time;
  if (guards.length < ALIENS.guards[hive.role] && time >= hive.nextGuard) {
    spawnCreature(state, hive, hive.spawned % 3 === 2 ? 'ancient' : 'reptile');
    hive.nextGuard = time + ALIENS.guardRespawn;
  }
  const colony = hive.target && state.factions.get(hive.target);
  if (!colony || colony.defeat) return;
  if (!hive.scouted && time >= ALIENS.scoutAt) {
    hive.scouted = true;
    spawnCreature(state, hive, 'reptile', { raid: 'scout', raidTarget: colony.country, speed: 4.6, damage: 0 });
  }
  hive.nextRaid ??= ALIENS.firstRaidAt;
  if (time < hive.nextRaid) return;
  hive.nextRaid += ALIENS.raidInterval;
  const planned = Math.min(ALIENS.maxRaidSize, ALIENS.firstRaidSize + Math.floor(hive.wave * ALIENS.raidGrowth));
  const size = Math.max(1, Math.round(planned * state.world.difficulty.raids));
  const ancients = hive.wave + 1 >= ALIENS.ancientsFromRaid ? Math.floor(size / 3) : 0;
  hive.wave++;
  for (let index = 0; index < size; index++) {
    spawnCreature(state, hive, index < ancients ? 'ancient' : 'reptile', { raid: 'assault', raidTarget: colony.country });
  }
  log(colony, `Alien raid ${hive.wave}: ${size} creatures are moving on the colony from the ${compass(colony.home, hive)}.`);
}

// Creatures cannot reach aircraft, but a hive spits acid at any that come close.
function spitAtAircraft(state, hive) {
  if (state.time < (hive.nextSpit ?? 0)) return;
  let prey = null;
  for (const colony of state.factions.values()) {
    if (colony.defeat) continue;
    for (const unit of colony.units) {
      if (unit.health > 0 && isAir(unit) && distance(unit, hive) < Math.min(HIVE_SPIT.range, prey ? distance(prey, hive) : Infinity)) prey = unit;
    }
  }
  if (!prey) return;
  Object.assign(hive, { nextSpit: state.time + HIVE_SPIT.cooldown, fired: state.time, shotTarget: combatPosition(prey) });
  applyCombatDamage(state, hive, prey, HIVE_SPIT.damage);
  if (prey.health > 0) return;
  prey.health = 0;
  log(state.factions.get(prey.factionId), `${UNITS[prey.type].name} brought down by hive acid.`);
}

function raidTargets(colony) {
  return [...colony.units.filter((unit) => !isAir(unit)), ...colony.buildings.filter((building) => building.type !== 'wall')]
    .filter((item) => item.health > 0 && (item.progress === undefined || item.progress > 0));
}

function advanceRaider(state, enemy, dt) {
  const { world } = state;
  const colony = state.factions.get(enemy.raidTarget);
  const clearance = enemy.kind === 'ancient' ? 0.9 : 0.66;
  if (!colony || colony.defeat) {
    // With nothing left to raid, survivors settle where they stand as guards.
    enemy.raid = null;
    enemy.den = { x: enemy.x, z: enemy.z };
    return;
  }
  if (enemy.raid === 'scout') {
    if (!enemy.lingerUntil) {
      const back = Math.atan2(enemy.z - colony.home.z, enemy.x - colony.home.x);
      const lookout = { x: colony.home.x + Math.cos(back) * 15, z: colony.home.z + Math.sin(back) * 15 };
      if (travelEntity(world, enemy, lookout, dt, state.time, enemy.speed, clearance, 1.5, null, null)) {
        enemy.lingerUntil = state.time + 8;
        log(colony, `An alien scout is watching the colony from the ${compass(colony.home, enemy)}. Raids will follow.`);
      }
    } else if (state.time >= enemy.lingerUntil
      && travelEntity(world, enemy, enemy.den, dt, state.time, enemy.speed, clearance, 3, null, null)) {
      enemy.raid = null;
    }
    return;
  }
  const targets = raidTargets(colony);
  let prey = enemy.prey?.health > 0 && distance(enemy.prey, enemy) < 16 ? enemy.prey : null;
  prey ??= targets.filter((item) => distance(item, enemy) < 12 && world.navigation.clearShot(enemy, item))
    .sort((a, b) => distance(a, enemy) - distance(b, enemy))[0];
  // March on the nearest structure; engage anything that comes within reach on the way.
  prey ??= targets.filter((item) => item.progress !== undefined).sort((a, b) => distance(a, enemy) - distance(b, enemy))[0];
  enemy.prey = prey;
  if (!prey) return;
  const range = prey.progress !== undefined ? buildingFootprint(prey).radius + clearance + 0.3 : 1.75;
  const reached = travelEntity(world, enemy, prey, dt, state.time, enemy.speed, clearance, range, null,
    (point) => world.navigation.clearShot(point, prey));
  if (!reached || enemy.cooldown > 0) return;
  applyCombatDamage(state, enemy, prey, enemy.damage);
  enemy.heading = Math.atan2(prey.x - enemy.x, prey.z - enemy.z);
  enemy.cooldown = 1.45;
  if (prey.health <= 0) {
    prey.health = 0;
    log(colony, prey.progress === undefined ? `${UNITS[prey.type].name} killed by alien raiders.`
      : `${BUILDINGS[prey.type].name} disabled by alien raiders. Send a rover to repair it.`);
  }
}

function destroyHive(state, hive) {
  hive.health = 0;
  state.world.navigation.removeStructure(hive);
  log(state, hive.role === 'brood' ? 'Brood hive destroyed. The alien raids have stopped.' : 'Alien nest destroyed.');
  const victim = hive.target && state.factions.get(hive.target);
  if (victim && victim !== state) log(victim, 'The brood hive has been destroyed. The alien raids have stopped.');
}

export const FAMINE_DEPARTURE_INTERVAL = 30;

// Food upkeep scales with population. Warn before stores run dry; once they are empty and
// still shrinking, colonists periodically leave until upkeep matches production again.
function advanceFoodSupply(state, foodRate, dt) {
  const food = state.resources.food;
  if (food >= 40 || foodRate >= 0) state.foodWarned = false;
  if (foodRate < 0 && food > 0 && food < 20 && !state.foodWarned) {
    state.foodWarned = true;
    log(state, `Food reserves are running low (${Math.ceil(food / -foodRate)}s left). Build a Farm to feed the colony.`);
  }
  if (foodRate >= 0 || food > 0) { state.famine = 0; return; }
  state.famine = (state.famine || 0) + dt;
  const floor = Math.max(4, state.units.length + carriedUnits(state).length);
  if (state.famine < FAMINE_DEPARTURE_INTERVAL || state.population <= floor) return;
  state.famine = 0;
  state.population--;
  log(state, `Food stores are empty. A colonist has left the colony. Population ${state.population}.`);
}

function advanceColony(state, dt) {
  state.units = state.units.filter((unit) => {
    if (unit.health > 0) return true;
    if (unit.cargo?.length) sinkCargo(null, state, unit);
    leaveUnitRemains(state, unit);
    return false;
  });
  advanceCommandUpgrade(state, dt);
  advanceResearch(state, dt);
  advanceShieldInstallations(state, dt);
  selfRepair(state, dt);
  const { rates, poweredShields } = productionDetails(state, dt);
  const income = state.controller === 'ai' ? state.world.difficulty.income : 1;
  for (const [resource, rate] of Object.entries(rates)) {
    state.resources[resource] = Math.max(0, state.resources[resource] + rate * (rate > 0 ? income : 1) * dt);
  }
  for (const building of state.buildings) {
    if (building.progress !== 1 || building.health <= 0 || !building.deposit) continue;
    building.deposit.amount = Math.max(0, building.deposit.amount - dt * buildingOutput(state, building));
  }
  advanceFoodSupply(state, rates.food, dt);
  if (state.population < capacity(state) && rates.food > 0 && state.resources.food >= 36 && state.time >= (state.nextColonist || 0)) {
    state.population++;
    state.resources.food -= 8;
    state.nextColonist = state.time + 16;
    log(state, `A new colonist has arrived. Population ${state.population}.`);
  }
  for (const facility of state.buildings) {
    if (facility.progress !== 1 || facility.health <= 0) continue;
    if (facility.shield) {
      const shield = facility.shield;
      shield.powered = poweredShields.has(facility);
      if (shield.powered && shield.health < CITADEL_SHIELD.health) {
        const seconds = clamp(state.time - shield.hitAt - CITADEL_SHIELD.rechargeDelay, 0, dt);
        shield.health = Math.min(CITADEL_SHIELD.health, shield.health + CITADEL_SHIELD.rechargeRate * seconds);
      }
    }
    if (BUILDINGS[facility.type].trains) advanceTraining(state, facility, dt);
    if (facility.launch) advanceLaunch(state, facility, dt);
  }
  const command = state.buildings[0];
  while (command.repeatBacklog.length && !queueUnit(state, command.repeatBacklog[0])) {
    command.repeatBacklog.shift();
  }
}

function advanceLaunch(state, uplink, dt) {
  uplink.launch.remaining -= dt;
  if (uplink.launch.remaining > 1e-8) return;
  const satellite = { ...uplink.launch.target, vision: orbitalVision(state), launchedAt: state.time };
  state.satellites.push(satellite);
  uplink.satellite = satellite;
  uplink.launch = null;
  log(state, 'Survey Satellite online. Orbital coverage is now active.');
}

function* launchPoints(state, facility, type) {
  const { world } = state;
  const { navigation } = world;
  const clearance = unitClearance(type);
  const separation = buildingFootprint(facility).radius + clearance + 0.6;
  for (let index = 0; index < 16; index++) {
    const angle = 0.85 + index * Math.PI / 8 + (state.recruited % 4) * 0.17;
    const candidate = { x: facility.x + Math.sin(angle) * separation, z: facility.z + Math.cos(angle) * separation };
    if (!navigation.inBounds(candidate) || !canTravelAt(world, type, candidate)) continue;
    if (UNITS[type].naval && (world.shoreDistance(candidate.x, candidate.z) > -clearance
      || world.shoreDistance((facility.x + candidate.x) / 2, (facility.z + candidate.z) / 2) > -clearance)) continue;
    if (!navigation.intersects(facility, candidate, clearance, (shape) => shape.entity !== facility)) yield candidate;
  }
}

function advanceTraining(state, facility, dt) {
  const queue = trainingQueue(state, facility);
  const training = queue[0];
  if (!training) return;
  training.remaining = Math.max(0, training.remaining - dt);
  if (training.remaining > 1e-8) return;
  const radius = unitHitRadius(training.type);
  let point = UNITS[training.type].air ? { x: facility.x, z: facility.z } : null;
  if (!point) for (const candidate of launchPoints(state, facility, training.type)) {
    if (!unitInPath(nearbyUnits(state, candidate, radius + 2), candidate, candidate, radius)) {
      point = candidate;
      break;
    }
  }
  if (!point) return;
  const recruit = addUnit(state, training.type, point.x, point.z);
  for (const point of facility.rallyPoints) setUnitOrder(recruit, { kind: 'move', ...point }, true);
  queue.shift();
  state.recruited++;
  state.stats.trained++;
  if (facility.repeatProduction) facility.repeatBacklog.push(training.type);
  const name = facility.type === 'command' ? 'Command' : BUILDINGS[facility.type].name;
  log(state, facility.rallyPoints.length ? `${UNITS[training.type].name} following the rally route.` : `${UNITS[training.type].name} ready at ${name}.`);
}

const SEA_CELL = 3;
const HARBOR_REACH = 84;
const MIN_SEA = 250;
const seaCharts = new WeakMap();

// Labels every stretch of water that ships can sail, so nobody builds a navy on a pond.
function seaChart(world) {
  if (seaCharts.has(world)) return seaCharts.get(world);
  const columns = Math.ceil(MAP_WIDTH / SEA_CELL);
  const total = columns * columns;
  const seas = new Int32Array(total);
  const sizes = [0];
  const deep = (cell) => world.shoreDistance(MAP_MIN_X + (cell % columns + 0.5) * SEA_CELL, MAP_MIN_Z + (Math.floor(cell / columns) + 0.5) * SEA_CELL) < -2.2;
  const open = Uint8Array.from({ length: total }, (_, cell) => deep(cell) ? 1 : 0);
  for (let start = 0; start < total; start++) {
    if (!open[start] || seas[start]) continue;
    const id = sizes.length;
    sizes.push(0);
    const pending = [start];
    seas[start] = id;
    while (pending.length) {
      const cell = pending.pop();
      sizes[id]++;
      const column = cell % columns;
      for (const next of [column ? cell - 1 : -1, column < columns - 1 ? cell + 1 : -1, cell - columns, cell + columns]) {
        if (next < 0 || next >= total || !open[next] || seas[next]) continue;
        seas[next] = id;
        pending.push(next);
      }
    }
  }
  const chart = { sizes, seaAt: ({ x, z }) => seas[Math.floor((z - MAP_MIN_Z) / SEA_CELL) * columns + Math.floor((x - MAP_MIN_X) / SEA_CELL)] ?? 0 };
  seaCharts.set(world, chart);
  return chart;
}

// The nearest place for a Shipyard on the widest sea that touches the colony's land and that its rovers can get to.
function harborSite(colony, rovers) {
  const { world, home } = colony;
  if (!world.hasWater || !rovers.length) return null;
  const { sizes, seaAt } = seaChart(world);
  const spots = [];
  for (let dx = -HARBOR_REACH; dx <= HARBOR_REACH; dx += 3) {
    for (let dz = -HARBOR_REACH; dz <= HARBOR_REACH; dz += 3) {
      const spot = { x: home.x + dx, z: home.z + dz };
      if (Math.hypot(dx, dz) > HARBOR_REACH || !world.navigation.inBounds(spot) || territoryOwner(world, spot) !== colony.country) continue;
      const size = sizes[seaAt(spot)];
      if (size >= MIN_SEA) spots.push({ ...spot, size, gap: Math.hypot(dx, dz) });
    }
  }
  spots.sort((a, b) => b.size - a.size || a.gap - b.gap);
  const tried = [];
  for (const spot of spots) {
    if (outOfReach(colony, spot) || colony.blockedSites?.some((blocked) => distance(blocked, spot) < 6)
      || tried.some((other) => distance(other, spot) < 9)) continue;
    const site = buildingSite(colony, 'shipyard', { x: spot.x, z: spot.z });
    if (site.error) continue;
    tried.push(spot);
    const rover = rovers.reduce((best, unit) => distance(unit, spot) < distance(best, spot) ? unit : best);
    if (world.navigation.route(rover, site, unitClearance('rover'), 4).reaches) return site;
    if (tried.length >= 6) break;
  }
  return null;
}

function bestConstructionSite(colony, type, rovers) {
  if (type === 'shipyard') return harborSite(colony, rovers);
  let best;
  let bestScore = -Infinity;
  const scoreSite = (point) => {
    if (outOfReach(colony, point)) return;
    if (colony.blockedSites?.some((blocked) => distance(blocked, point) < 6)) return;
    const site = buildingSite(colony, type, point);
    if (site.error) return;
    // Only consider sites a rover can drive straight to; this keeps crews off plateaus behind ridges.
    if (!site.deposit && !rovers.some((rover) => colony.world.navigation.clearLine(rover, site, unitClearance('rover')))) return;
    const travel = Math.min(...rovers.map((rover) => distance(rover, site))) / UNITS.rover.speed;
    const biome = colony.world.sample(site.x, site.z);
    const output = siteOutput(type, biome);
    // Non-producing structures (factories, towers, habitats) just go where crews can build them quickly.
    const yieldRate = BUILDINGS[type].produces && output > 0 ? output : 1;
    const supplyBonus = site.deposit ? 0.9 + Math.min(site.deposit.amount / 940, 1) * 0.1 : 1;
    const score = yieldRate * supplyBonus / (BUILDINGS[type].time / (BIOMES[biome].buildSpeed ?? 1) + travel);
    if (score > bestScore) { best = site; bestScore = score; }
  };
  if (BUILDINGS[type].deposit) {
    // Prefer surveyed supply sites; fall back to any owned deposit (crystal and vents have no surface supply).
    const owned = colony.supplySites.some((site) => site.type === BUILDINGS[type].deposit) ? colony.supplySites
      : colony.world.deposits.filter((site) => territoryOwner(colony.world, site) === colony.country);
    // Extra extractors stay within reach of home; a colony without any goes as far as it must.
    const reach = standing(colony, type) ? EXPANSION_REACH : Infinity;
    for (const site of owned) if (site.type === BUILDINGS[type].deposit && distance(site, colony.home) < reach) scoreSite(site);
  } else {
    const reach = 27;
    for (let dx = -reach; dx <= reach; dx += 3) {
      for (let dz = -reach; dz <= reach; dz += 3) {
        scoreSite({ x: colony.home.x + dx, z: colony.home.z + dz });
      }
    }
  }
  return best;
}

const commandTier = (colony) => colony.buildings[0].tier ?? 1;
const standing = (colony, type) => colony.buildings.filter((building) => building.type === type
  && (!building.deposit || building.deposit.amount > 0)).length;
// Housing beyond this only feeds an idle population; surplus goes into development instead.
const populationTarget = (colony) => 15 + commandTier(colony) * 15;
// Rivals keep pace with their income: a harder setting reaches each milestone sooner, a relaxed one later.
const AI_MILESTONES = { expansion: 150, tier2: 330, tier3: 840 };
const milestone = (colony, id) => AI_MILESTONES[id] * (1.2 - colony.personality.economy * 0.3) / colony.world.difficulty.income;
// How many extractors of a kind a colony wants to run by now. Thrifty and expansive leaders spread out faster.
function extractorTarget(colony, type) {
  const { economy, expansion } = colony.personality;
  if (type === 'mine' && colony.resources.metal > 1200) return 1;
  const since = colony.time - milestone(colony, 'expansion');
  if (since < 0) return 1;
  const growth = 1 + Math.floor(since / (260 - 110 * Math.max(economy, expansion)));
  if (type === 'mine') return Math.min(growth + 1, 1 + commandTier(colony) + (Math.max(economy, expansion) > 0.6 ? 1 : 0));
  return colony.resources[BUILDINGS[type].deposit] < 150 ? Math.min(growth, commandTier(colony)) : 1;
}
const EXPANSION_REACH = 150;

const atWarWith = (colony) => colony.diplomacy.wars(colony.country)
  .map((pair) => colony.factions.get(pair.factions.find((id) => id !== colony.country)));
// Warlike colonies keep a fleet anyway; the others build one when an enemy lies across the water or a neighbour puts warships to sea.
const wantsFleet = (colony) => colony.personality.military > 0.7 || atWarWith(colony).some((rival) => outOfReach(colony, rival))
  || rivalFleet(colony) > 0;
const fleetCap = (colony) => 3 + Math.round(colony.personality.military * 4);
const rivalFleet = (colony) => Math.max(0, ...[...colony.knownFactions].map((id) => colony.factions.get(id))
  .filter((rival) => rival && !rival.defeat).map((rival) => rival.units.filter(isWarship).length));

// Aggressive colonies take to the air early, everyone else once Command is fully grown or a neighbour does it first.
const wantsWing = (colony) => colony.personality.aggression > 0.6 || commandTier(colony) >= 3 || rivalWing(colony) > 0;
const wingCap = (colony) => 3 + Math.round(colony.personality.military * 5);
const rivalWing = (colony) => Math.max(0, ...[...colony.knownFactions].map((id) => colony.factions.get(id))
  .filter((rival) => rival && !rival.defeat).map((rival) => rival.units.filter((unit) => isAir(unit) && isMilitary(unit)).length));

// Spends surplus on progression: upgrades, advanced production, extractors and research.
function planDevelopment(colony, rates, rovers) {
  const command = colony.buildings[0];
  const tier = command.tier ?? 1;
  const owns = (type) => colony.buildings.some((building) => building.type === type);
  const build = (type) => {
    if (!rovers.length || !canAfford(colony, BUILDINGS[type].cost)) return false;
    const site = bestConstructionSite(colony, type, rovers);
    if (!site || orderBuilding(colony, type, site, rovers.slice(0, 2))) return false;
    colony.lastAction = `Building a ${BUILDINGS[type].name}`;
    return true;
  };
  // Colonies without a biomass grove convert surplus food into biomass instead of stalling.
  const reclaimer = colony.buildings.find((building) => building.type === 'reclaimer' && building.progress === 1);
  if (reclaimer) {
    const recipe = colony.resources.biomass < 120 && colony.resources.food > 200 ? 'biomass'
      : colony.resources.metal < 120 && colony.resources.biomass > 250 ? 'metal' : 'off';
    if (reclaimer.recipe !== recipe) setConverterRecipe(colony, reclaimer, recipe);
  }
  // Spare energy becomes metal, the resource every army runs short of.
  for (const synthesizer of colony.buildings) {
    if (synthesizer.type !== 'synthesizer' || synthesizer.progress < 1) continue;
    const recipe = colony.resources.energy < 150 || colony.resources.metal > 900 ? 'off'
      : colony.resources.energy > 300 || synthesizer.recipe === 'metal' ? 'metal' : 'off';
    if (synthesizer.recipe !== recipe) setConverterRecipe(colony, synthesizer, recipe);
  }
  if (tier >= 2 && !owns('reclaimer') && !owns('bio') && colony.resources.biomass < 120 && build('reclaimer')) return true;
  if (colony.resources.metal < 140) return false;
  const upgrade = (next, ready) => tier === next - 1 && !command.upgrade && ready && colony.time > milestone(colony, `tier${next}`)
    && canAfford(colony, COMMAND_TIERS[next].cost) && !orderCommandUpgrade(colony);
  if (upgrade(2, true) || upgrade(3, owns('factory'))) { colony.lastAction = `Upgrading Command to Tier ${tier + 1}`; return true; }
  if (tier >= 2) {
    if (!owns('factory') && build('factory')) return true;
    if (!standing(colony, 'crystalTap') && colony.resources.crystal < 150 && build('crystalTap')) return true;
    if (!standing(colony, 'geoTap') && colony.resources.vent < 150 && build('geoTap')) return true;
    if (!owns('hydro') && rates.food < 0.8 && build('hydro')) return true;
    if ((owns('factory') || atWarWith(colony).length) && !owns('shipyard') && wantsFleet(colony) && !(colony.harborSearchAt > colony.time) && canAfford(colony, BUILDINGS.shipyard.cost)) {
      if (build('shipyard')) return true;
      colony.harborSearchAt = colony.time + 90;
    }
  }
  if (tier >= 2 && owns('factory') && !owns('airfield') && wantsWing(colony) && build('airfield')) return true;
  if (tier >= 3 && !owns('foundry') && build('foundry')) return true;
  if (tier >= 3 && !owns('synthesizer') && rates.energy > 1 && colony.resources.energy > 500 && build('synthesizer')) return true;
  const bastions = colony.buildings.filter((building) => building.type === 'bastion').length;
  // A full treasury buys a second foundry and stronger walls instead of piling up.
  const foundries = colony.buildings.filter((building) => building.type === 'foundry');
  if (tier >= 3 && colony.resources.metal > 700 && foundries.length === 1 && foundries[0].progress === 1
    && trainingQueue(colony, foundries[0]).length && build('foundry')) return true;
  if (tier >= 3 && bastions < 1 + (colony.personality.military > 0.75 ? 1 : 0) + Math.min(2, Math.floor(colony.resources.metal / 900))) {
    const site = towerSite(colony);
    if (site && canAfford(colony, BUILDINGS.bastion.cost) && !orderBuilding(colony, 'bastion', site, rovers.slice(0, 2))) {
      colony.lastAction = 'Building a Defense Bastion';
      return true;
    }
  }
  return false;
}

// Research needs no crew, so it carries on alongside construction. Fighters look into weapons first, builders into output.
function planResearch(colony, threatened) {
  if (colony.researchProject || commandTier(colony) < 2) return;
  const martial = threatened || colony.personality.military > colony.personality.economy;
  const weight = ([, item]) => (item.damage || item.armor ? martial ? 0 : 1 : martial ? 1 : 0) + item.tier;
  const project = Object.entries(RESEARCH).filter(([id, item]) => item.tier <= commandTier(colony) && !colony.research.has(id)
    && (!item.requires || colony.research.has(item.requires)) && canAfford(colony, item.cost)
    && colony.resources.metal - (item.cost.metal ?? 0) >= 60).sort((a, b) => weight(a) - weight(b))[0];
  if (project && !orderResearch(colony, project[0])) colony.lastAction = `Researching ${project[1].name}`;
}

const OUT_OF_REACH_TIME = 120;
const outOfReach = (colony, target) => (colony.outOfReach?.get(target) ?? 0) > colony.time;
const markOutOfReach = (colony, target) => (colony.outOfReach ??= new Map()).set(target, colony.time + OUT_OF_REACH_TIME);
// The same for ships: what no ship can get at may well be open to the army, and the other way round.
const outOfGunRange = (colony, target) => (colony.outOfGunRange?.get(target) ?? 0) > colony.time;
const markOutOfGunRange = (colony, target) => (colony.outOfGunRange ??= new Map()).set(target, colony.time + OUT_OF_REACH_TIME);

// Drops orders whose way is blocked, and avoids the same goal for a while, so nobody stands at a shore or ridge forever.
function abandonBlockedOrders(colony) {
  for (const [target, until] of colony.outOfReach ?? []) if (until <= colony.time) colony.outOfReach.delete(target);
  for (const [target, until] of colony.outOfGunRange ?? []) if (until <= colony.time) colony.outOfGunRange.delete(target);
  for (const unit of colony.units) {
    const { order, route } = unit;
    if (!order || !route || route.reaches || route.points.length) continue;
    if (order.kind === 'move' && (order.patrol || order.muster || order.intentFaction)) {
      if (order.intentFaction) markOutOfReach(colony, colony.factions.get(order.intentFaction));
      finishUnitOrder(unit);
    } else if (isWarship(unit)) {
      if (order.kind === 'attack' && route.failures >= 2) markOutOfGunRange(colony, order.target);
      if (order.kind === 'attackMove' || route.failures >= 2) finishUnitOrder(unit);
    } else if (['harvest', 'attack', 'capture'].includes(order.kind) && route.failures >= 2) {
      markOutOfReach(colony, order.kind === 'harvest' ? order.deposit : order.target);
      // Ground troops that cannot get through to a rival's land leave that front to the fleet for a while.
      const rival = colony.factions.get(order.target?.factionId);
      if (rival && !unit.landed && territoryOwner(colony.world, order.target) === rival.country) markOutOfReach(colony, rival);
      finishUnitOrder(unit);
    }
  }
}

// Cancels blueprints no crew can reach (e.g. behind a ridge) and remembers the spot so it is not chosen again.
function abandonUnreachableSites(colony) {
  const alternative = ({ type, deposit }) => colony.world.deposits.some((site) => site !== deposit && site.type === BUILDINGS[type].deposit
    && territoryOwner(colony.world, site) === colony.country && !outOfReach(colony, site));
  // Metal and biomass are worth waiting for; crews never stay tied to a tap they cannot get to.
  const essential = (building) => ['mine', 'bio'].includes(building.type) && !alternative(building)
    && !colony.buildings.some((other) => other.type === building.type && other.progress === 1 && other.deposit.amount > 0);
  for (const building of colony.buildings.filter((item) => item.progress === 0 && !essential(item))) {
    const crew = colony.units.filter((unit) => unit.order?.kind === 'build' && unit.order.building === building);
    if (!crew.length || !crew.every((unit) => unit.route && !unit.route.reaches)) { building.stuckSince = undefined; continue; }
    building.stuckSince ??= colony.time;
    if (colony.time - building.stuckSince < 12) continue;
    if (building.deposit) markOutOfReach(colony, building.deposit);
    else (colony.blockedSites ??= []).push({ x: building.x, z: building.z });
    removeBuilding(colony, building, 'cancel');
    colony.lastAction = `Abandoning an unreachable ${BUILDINGS[building.type].name} site`;
  }
}

function planIndustry(colony, rates, rovers) {
  abandonUnreachableSites(colony);
  if (!rovers.length) return;
  // Resume blueprints whose crew was lost; otherwise they block that building type forever.
  const crewed = new Set(colony.units.map((unit) => unit.order?.kind === 'build' && unit.order.building).filter(Boolean));
  const stalled = colony.buildings.find((building) => building.progress < 1 && !crewed.has(building)
    && (!building.materialShortage || colony.resources[building.materialShortage] >= 20));
  if (stalled && !assistConstruction(colony, stalled, [rovers[0]])) {
    colony.lastAction = `Resuming ${BUILDINGS[stalled.type].name} construction`;
    return;
  }
  const has = (type) => colony.buildings.some((building) => building.type === type && (!building.deposit || building.deposit.amount > 0));
  const underConstruction = (type) => colony.buildings.some((building) => building.type === type && building.progress < 1);
  const expand = (type) => has(type) && !underConstruction(type) && standing(colony, type) < extractorTarget(colony, type);
  const plans = [
    ['mine', !has('mine')],
    ['bio', !has('bio')],
    ['solar', !has('solar') || (rates.energy < 0.4 && !underConstruction('solar'))],
    ['farm', !has('farm') || (rates.food < 0.35 && !underConstruction('farm'))],
    ['mine', expand('mine')],
    ['habitat', colony.population >= capacity(colony) - 1 && capacity(colony) < populationTarget(colony) && !underConstruction('habitat')],
    ['bio', expand('bio')],
  ];
  // Fund a reachable, unpaid extractor before starting anything (other than food) that competes for metal.
  const funding = colony.buildings.some((building) => building.progress < 1 && BUILDINGS[building.type].deposit
    && building.materialShortage && colony.units.some((unit) => unit.order?.building === building && unit.route?.reaches !== false));
  for (const [type, needed] of plans) {
    if (!needed || (funding && type !== 'farm')) continue;
    // Until a mine works, keep enough metal in reserve to pay for one.
    const reserve = type !== 'mine' && !colony.buildings.some((building) => building.type === 'mine' && building.progress === 1)
      ? BUILDINGS.mine.cost.metal : 0;
    if (colony.resources.metal - (BUILDINGS[type].cost.metal ?? 0) < reserve) continue;
    const site = bestConstructionSite(colony, type, rovers);
    if (!site || orderBuilding(colony, type, site, rovers)) continue;
    colony.lastAction = `Building a ${BUILDINGS[type].name}`;
    return;
  }
  if (colony.buildings.filter((building) => building.progress < 1).length < 1 + commandTier(colony)) planDevelopment(colony, rates, rovers);
}

function sendIdleRovers(colony) {
  const stockTargets = { metal: 260, biomass: 140 };
  const assigned = new Map();
  for (const unit of colony.units) {
    if (unit.order?.kind === 'harvest') assigned.set(unit.order.deposit, (assigned.get(unit.order.deposit) || 0) + unit.order.remaining);
  }
  for (const rover of colony.units) {
    if (rover.type !== 'rover' || rover.order) continue;
    let best;
    let bestScore = 0;
    for (const site of colony.supplySites) {
      // A deposit under a blueprint or extractor cannot be hand-harvested; skip it instead of idling there.
      if (outOfReach(colony, site) || colony.buildings.some((building) => building.deposit === site)) continue;
      const target = stockTargets[site.type];
      const shortage = Math.max(0, target - colony.resources[site.type]) / target;
      const amount = Math.min(20, site.surface - (assigned.get(site) || 0));
      const tripTime = distance(site, rover) / UNITS.rover.speed;
      const score = amount * shortage / (tripTime + 20 / 2.8);
      if (score > bestScore) { best = site; bestScore = score; }
    }
    if (!best) continue;
    const amount = Math.min(20, best.surface - (assigned.get(best) || 0));
    assigned.set(best, (assigned.get(best) || 0) + amount);
    setUnitOrder(rover, { kind: 'harvest', deposit: best, x: best.x, z: best.z, remaining: amount });
    colony.lastAction = `Gathering ${RESOURCES[best.type].name.toLowerCase()}`;
  }
}

const RELAY_REACH = MAP_WIDTH * 0.4;

// One rover at a time goes out for the nearest free relay that is not inside someone else's country.
function claimRelays(colony, rovers) {
  if (colony.time < 240 || rovers.length < 2 || colony.units.some((unit) => unit.order?.kind === 'capture')) return;
  const free = colony.world.outposts.filter((relay) => {
    if (!relay.relay || relay.owner || outOfReach(colony, relay) || distance(relay, colony.home) > RELAY_REACH) return false;
    const country = territoryOwner(colony.world, relay);
    return !country || country === colony.country || colony.diplomacy.canAttack(colony.country, country);
  });
  if (!free.length) return;
  const relay = free.reduce((best, item) => distance(item, colony.home) < distance(best, colony.home) ? item : best);
  const rover = rovers.reduce((best, item) => distance(item, relay) < distance(best, relay) ? item : best);
  setUnitOrder(rover, { kind: 'capture', target: relay, remaining: 4 });
  colony.lastAction = `Capturing a ${relay.name}`;
}

function clearGroves(colony, rovers) {
  if (colony.buildings.some((building) => building.type === 'bio' && building.deposit?.amount > 0)) return;
  const worker = rovers.find((rover) => !rover.order);
  if (!worker || rovers.some((rover) => rover.order?.deposit?.kind === 'tree')) return;
  const grove = colony.supplySites.filter((site) => site.type === 'biomass' && site.amount > 0)
    .reduce((nearest, site) => !nearest || distance(colony.home, site) < distance(colony.home, nearest) ? site : nearest, null);
  if (!grove) return;
  const tree = colony.world.gatherables.filter((node) => node.kind === 'tree' && node.surface > 0 && distance(node, grove) < 2.3)
    .reduce((nearest, node) => !nearest || distance(worker, node) < distance(worker, nearest) ? node : nearest, null);
  if (!tree) return;
  setUnitOrder(worker, { kind: 'harvest', deposit: tree, x: tree.x, z: tree.z, remaining: tree.surface });
  colony.lastAction = 'Clearing a biomass grove';
}

function planRecruits(colony, rates, underThreat) {
  // Without rovers there is no metal income, so always rebuild one first instead of waiting on income.
  const stranded = ![...colony.units, ...colony.queue].some((unit) => unit.type === 'rover');
  if (stranded && colony.queue.length < 2 && canAfford(colony, UNITS.rover.cost)) {
    if (!queueUnit(colony, 'rover')) colony.lastAction = 'Training a replacement Construction Rover';
    return;
  }
  if (rates.metal <= 0 || rates.food <= 0) return;
  const tier = commandTier(colony);
  const queues = colony.buildings.map((building) => trainingQueue(colony, building) ?? []);
  const roster = [...colony.units, ...carriedUnits(colony), ...queues.flat()];
  if (roster.length >= colony.population - 1) return;
  const count = (type) => roster.filter((unit) => unit.type === type).length;
  // Standing armies are capped by temperament so wars are contests, not massacres of 90-unit hordes.
  // They grow with Command, so early metal goes into mines rather than a crowd of idle Infantry.
  const operational = (type) => colony.buildings.filter((building) => building.type === type && building.progress === 1 && building.health > 0);
  const [factory] = operational('factory');
  const [foundry] = operational('foundry');
  const armyCap = Math.round((4 + colony.personality.military * 9) * (0.6 + tier * 0.4)) + (underThreat ? 6 : 0)
    + (factory ? 4 : 0) + (foundry ? 4 : 0) + Math.min(10, Math.floor(colony.resources.metal / 350));
  const army = roster.filter((unit) => UNITS[unit.type].combat && isGround(unit)).length;
  const rovers = count('rover') < Math.min(tier === 1 ? 5 : 6, Math.ceil(colony.population / 4));
  const [harbor] = operational('shipyard');
  const fleet = roster.filter((unit) => UNITS[unit.type].combat && UNITS[unit.type].naval).length;
  // One transport for colonies that like to fight, two once there is a war to carry troops to.
  if (harbor && count('transport') < (atWarWith(colony).length ? 2 : 1) && count('rover') >= 2 && army >= 5
    && canAfford(colony, UNITS.transport.cost) && !queueUnit(colony, 'transport', 1, harbor)) {
    colony.lastAction = 'Launching a Troop Transport';
    return;
  }
  // In peacetime a fleet only keeps pace with the strongest one around. Ships never come before a minimal army.
  const wanted = underThreat ? fleetCap(colony) : Math.min(fleetCap(colony), Math.max(2, rivalFleet(colony)));
  if (harbor && fleet < wanted && count('rover') >= 2 && army >= Math.min(6, 3 + fleet)) {
    const ship = fleet % 2 && canAfford(colony, UNITS.frigate.cost) ? 'frigate' : 'gunboat';
    if (canAfford(colony, UNITS[ship].cost) && !queueUnit(colony, ship, 1, harbor)) {
      colony.lastAction = `Launching a ${UNITS[ship].name}`;
      return;
    }
  }
  const [airfield] = operational('airfield');
  const wing = roster.filter((unit) => isAir(unit) && UNITS[unit.type].combat).length;
  const threatAloft = rivalWing(colony);
  const planes = underThreat ? wingCap(colony) : Math.min(wingCap(colony), Math.max(3, threatAloft));
  if (airfield && wing < planes && count('rover') >= 2 && army >= Math.min(8, 4 + wing) && trainingQueue(colony, airfield).length < 2) {
    // Enough fighters to meet the rival's aircraft, and strike planes with the rest.
    const plane = count('interceptor') < Math.max(1, Math.ceil(threatAloft * 0.5)) ? 'interceptor' : count('gunship') <= count('bomber') ? 'gunship' : 'bomber';
    if (canAfford(colony, UNITS[plane].cost) && !queueUnit(colony, plane, 1, airfield)) {
      colony.lastAction = `Launching ${plane === 'interceptor' ? 'an' : 'a'} ${UNITS[plane].name}`;
      return;
    }
  }
  const type = (underThreat || (colony.personality.military > 0.75 && count('infantry') < 3)) && army < armyCap ? 'infantry'
    : rovers ? 'rover' : count('scout') < 2 ? 'scout' : army < armyCap ? 'infantry' : null;
  if (!type) return;
  // Advanced facilities turn the same army cap into a stronger force rather than a larger one.
  const ready = (kind) => operational(kind).find((building) => trainingQueue(colony, building).length < 2);
  let trainee = type;
  let facility = colony.buildings[0];
  if (type === 'infantry') {
    const heavy = ready('foundry');
    const light = ready('factory');
    const pick = (options) => options.find((option) => canAfford(colony, UNITS[option].cost));
    // One siege gun for every two tanks: enough to crack towers without leaving the guns unescorted.
    const advanced = heavy && pick(count('siege') * 2 < count('vanguard') ? ['siege', 'vanguard'] : ['vanguard'])
      || light && pick(count('skirmisher') > count('sentinel') ? ['sentinel', 'skirmisher'] : ['skirmisher', 'sentinel']);
    if (advanced) { trainee = advanced; facility = heavy && ['vanguard', 'siege'].includes(advanced) ? heavy : light; }
    // Facing enemy tanks or aircraft, bring launchers first.
    const tanks = atWarWith(colony).reduce((sum, rival) => sum + rival.units.filter((unit) => unit.type === 'vanguard').length, 0);
    const launchers = light && count('sentinel') < Math.min(Math.max(tanks, threatAloft * 0.7), armyCap * 0.4) && canAfford(colony, UNITS.sentinel.cost);
    if (launchers) { trainee = 'sentinel'; facility = light; }
    // Weaker troops only fill part of the army once something better can be built, so there is room for it.
    const share = launchers ? 1 : trainee === 'infantry' ? foundry ? 0.3 : factory ? 0.5 : 1 : foundry && facility !== heavy ? 0.65 : 1;
    if (army >= armyCap * share) return;
  }
  if (trainingQueue(colony, facility).length >= 2) return;
  if (colony.resources.metal < (UNITS[trainee].cost.metal ?? 0) + 42 || !canAfford(colony, UNITS[trainee].cost)) return;
  if (!queueUnit(colony, trainee, 1, facility)) colony.lastAction = `Training ${UNITS[trainee].name}`;
}

const MUSTER_RADIUS = 7;
const HUNTING_REACH = 130;

// Gathers a scattered army at its centre of mass; returns true while units are still regrouping.
function musterArmy(colony, units) {
  if (colony.units.some((unit) => unit.order?.muster > colony.time)) return true;
  const centre = { x: units.reduce((sum, unit) => sum + unit.x, 0) / units.length,
    z: units.reduce((sum, unit) => sum + unit.z, 0) / units.length };
  const stragglers = units.filter((unit) => distance(unit, centre) > MUSTER_RADIUS);
  if (!stragglers.length || stragglers.some((unit) => !canTravelAt(colony.world, unit.type, centre))
    || colony.world.navigation.intersects(centre, centre, 1)) return false;
  for (const unit of stragglers) setUnitOrder(unit, { kind: 'move', ...centre, muster: colony.time + 20 });
  colony.lastAction = 'Regrouping the army before advancing';
  return true;
}

// Looks for a way to a front once for the whole army instead of letting every soldier find out alone.
function frontOpen(colony, troops, front, targets = [front]) {
  if (outOfReach(colony, front)) return false;
  colony.fronts ??= new Map();
  for (const [known, until] of colony.fronts) if (until <= colony.time) colony.fronts.delete(known);
  if (colony.fronts.has(front)) return true;
  const { world } = colony;
  const [leader] = troops;
  const target = targets.reduce((best, item) => distance(leader, item) < distance(leader, best) ? item : best);
  const pass = borderPass(colony, { kind: 'attack' });
  const allowed = (point) => canTravelAt(world, leader.type, point) && pass(point);
  if (world.navigation.route(leader, target, unitClearance(leader.type), UNITS[leader.type].combat.range, allowed, null, null, false).reaches) {
    colony.fronts.set(front, colony.time + 60);
    return true;
  }
  markOutOfReach(colony, front);
  return false;
}

function withinGunRangeOfWater(world, target, range) {
  if (world.isWater(target.x, target.z)) return true;
  if (!world.hasWater) return false;
  for (let step = 0; step < 16; step++) {
    const angle = step * Math.PI / 8;
    if (world.isWater(target.x + Math.cos(angle) * range * 0.85, target.z + Math.sin(angle) * range * 0.85)) return true;
  }
  return false;
}

function planMilitary(colony) {
  const { diplomacy, country, world } = colony;
  const combat = colony.units.filter((unit) => isMilitary(unit) && isGround(unit));
  // Colonies that can patch units in the field rotate the wounded out instead of losing them.
  const wounded = (unit, share) => colony.research.has('fieldRepair') && unit.health < UNITS[unit.type].health * share;
  const available = combat.filter((unit) => !unit.landed && (!unit.order || unit.order.patrol) && !wounded(unit, 0.7));
  for (const pair of diplomacy.wars(country)) {
    const other = colony.factions.get(pair.factions.find((id) => id !== country));
    const intruders = intrudingUnits(other, country).filter(isGround);
    // With Command down, the rovers are all that can still bring a colony back.
    const beaten = other.buildings[0].health < maxBuildingHealth(other.buildings[0]) * 0.15;
    const crews = beaten ? other.units.filter((unit) => unit.type === 'rover' && unit.health > 0 && !outOfReach(colony, unit)) : [];
    const targets = (intruders.length ? intruders : crews.length ? crews : [...other.units.filter((unit) => isMilitary(unit) && isGround(unit)), ...other.buildings])
      .filter((target) => target.type !== 'wall' && target.health > 0 && !outOfReach(colony, target));
    // Only march out with a clear field advantage; otherwise hold near home where towers and Command help.
    const ours = landStrength(colony);
    const theirs = landStrength(other);
    const outnumber = ours > theirs * (1.35 - colony.personality.aggression * 0.4);
    // Even a cautious colony finishes a war it has clearly won.
    const canAdvance = colony.conquestTarget === other.country || (combat.length >= 4 && ours > theirs * 2.2)
      || (outnumber && (colony.personality.aggression > 0.6 || combat.some((unit) => territoryOwner(world, unit) === other.country)));
    // Offensives that have clearly failed pull back to the towers at home rather than feeding units in one by one.
    const routed = !canAdvance && ours < theirs * 0.6;
    for (const unit of combat) {
      if (unit.landed || unit.order?.kind !== 'attack' || territoryOwner(world, unit) !== other.country || !(routed || wounded(unit, 0.35))) continue;
      const angle = unit.id * 2.4;
      const post = { x: colony.home.x + Math.cos(angle) * 9, z: colony.home.z + Math.sin(angle) * 9 };
      setUnitOrder(unit, { kind: 'move', ...(canTravelAt(world, unit.type, post) ? post : colony.home) });
      colony.lastAction = routed ? 'Falling back to defend home' : 'Pulling wounded units back for repairs';
    }
    const nearest = (unit, options) => options.reduce((best, enemy) => !best || distance(unit, enemy) < distance(unit, best) ? enemy : best, null);
    // Troops put ashore have no way back on foot, so they press on with whatever they can reach.
    for (const unit of combat.filter((item) => item.landed === other.country && !item.order)) {
      const target = nearest(unit, targets.filter((enemy) => canTravelAt(world, unit.type, enemy)));
      if (target) orderFactionAttack(colony, [unit], target);
    }
    const troops = available;
    // Routes already keep clear of countries at peace; a front with no way through is left alone until later.
    const ashore = targets.filter((target) => canTravelAt(world, 'infantry', target));
    const landTargets = intruders.length || (canAdvance && troops.length && ashore.length && frontOpen(colony, troops, other, ashore)) ? ashore
      : canAdvance ? [] : ashore;
    // An advancing army regroups first so it arrives together instead of strung out and beaten piecemeal.
    if (canAdvance && landTargets.length && !intruders.length && troops.length >= 3
      && !combat.some((unit) => unit.order?.kind === 'attack') && musterArmy(colony, troops)) return;
    for (const unit of troops) {
      const target = nearest(unit, landTargets);
      if (!target || (!canAdvance && !intruders.length && distance(unit, target) > 22)
        || (intruders.length && !frontOpen(colony, [unit], target))) continue;
      orderFactionAttack(colony, [unit], target);
    }
    if (available.some((unit) => unit.order?.kind === 'attack')) return;
  }
  if (!available.length) return;
  // Clear wildlife that threatens the colony's workers and build sites.
  // Hives and anything farther out wait until a proper force can go.
  const ground = available;
  const hunting = ground.length >= 6 ? HUNTING_REACH : 45;
  const pest = colony.hostiles.filter((hostile) => hostile.health > 0 && distance(hostile, colony.home) < (hostile.hiveId || hostile.kind === 'hive' ? hunting * 2 : hunting)
    && (hostile.kind !== 'hive' || (ground.length >= 10 && ground.some((unit) => UNITS[unit.type].combat.shell)))
    && (distance(hostile, colony.home) < 45 || hostile.target === country || territoryOwner(world, hostile) === country)
    && !outOfReach(colony, hostile)).sort((a, b) => distance(a, colony.home) - distance(b, colony.home))[0];
  if (pest) {
    const hunters = ground.filter((unit) => !crossesTerritory(world, unit, pest,
      (id) => id && id !== country && !diplomacy.canAttack(country, id))).slice(0, pest.kind === 'hive' ? 14 : 4);
    if (hunters.length && frontOpen(colony, hunters, pest)) {
      for (const unit of hunters) setUnitOrder(unit, { kind: 'attack', target: pest });
      colony.lastAction = 'Clearing hostile wildlife';
      return;
    }
  }
  if (combat.length < 3 || ground.length < 2) return;
  const candidate = [...colony.knownFactions].map((id) => ({ id, score: intrusionScore(diplomacy, country, id) }))
    .filter(({ id, score }) => score >= 37 && !outOfReach(colony, colony.factions.get(id))).sort((a, b) => b.score - a.score)[0];
  if (!candidate || colony.units.some((unit) => unit.order?.intentFaction === candidate.id)) return;
  const target = colony.factions.get(candidate.id);
  let party = ground.slice(0, 3);
  let crossing = borderCrossing(colony, party[0], target);
  if (!crossing) {
    // No way over land: show the flag off the rival's coast instead.
    party = colony.units.filter((unit) => isWarship(unit) && (!unit.order || unit.order.patrol)).slice(0, 4);
    const landing = party.length >= 2 && findLanding(colony, party[0], clearGround(world, target.buildings[0]) ?? target.home);
    crossing = landing && borderCrossing(colony, party[0], target, landing, 0.4);
  }
  if (!crossing) { markOutOfReach(colony, target); return; }
  for (const unit of party) setUnitOrder(unit, { kind: 'move', ...crossing, intentFaction: candidate.id });
  colony.lastAction = isNaval(party[0]) ? `Sending warships toward ${target.name}` : `Sending a military detachment toward ${target.name}`;
}

const LANDING_PARTY = 5;

// Runs the transports: assaults on a rival's coast during a war, and the trip home for troops a peace left behind.
function planLandings(colony) {
  const ships = colony.units.filter((unit) => UNITS[unit.type].hold && unit.health > 0);
  if (!ships.length) return;
  const { world, country } = colony;
  const wars = atWarWith(colony);
  const loading = ships.some((ship) => ship.order?.kind === 'load');
  // Warships of either side close enough to decide whether a convoy gets through.
  const around = (units, ship) => combinedStrength(units.filter((unit) => isWarship(unit) && distance(unit, ship) < 40));
  for (const ship of ships) {
    if (ship.order?.landed && distance(ship, ship.order) > 30
      && around(wars.flatMap((other) => other.units), ship) > around(colony.units, ship) * 1.4) {
      ship.mission = null;
      if (!orderUnload(colony, ship, clearGround(world, colony.buildings[0]) ?? colony.home)) colony.lastAction = 'Turning a landing force back';
      colony.landingAt = colony.time + 120;
    }
    // A convoy sails together once every ship has its troops aboard.
    if (ship.order || !ship.cargo.length || loading) continue;
    // Nobody puts to sea with enemy warships right outside, at least not for the first minute and a half.
    ship.sailBy ??= colony.time + 90;
    if (colony.time < ship.sailBy && wars.some((other) => other.units.some((unit) => isWarship(unit) && unit.health > 0 && distance(unit, ship) < 60))) continue;
    ship.sailBy = undefined;
    const rival = wars.find((other) => other.country === ship.mission);
    const goal = rival && landingGoal(colony, ship, rival);
    if (goal && !orderUnload(colony, ship, goal, false, { landed: rival.country })) colony.lastAction = `Landing troops in ${rival.name}`;
    else {
      ship.mission = null;
      if (!orderUnload(colony, ship, clearGround(world, colony.buildings[0]) ?? colony.home)) colony.lastAction = 'Bringing troops home by sea';
    }
  }
  const idle = ships.filter((ship) => !ship.order && !ship.cargo.length && ship.health > UNITS[ship.type].health * 0.5);
  if (!idle.length || loading) return;
  const stranded = colony.units.filter((unit) => unit.landed && !wars.some((rival) => rival.country === unit.landed)
    && (!unit.order || (unit.order.kind === 'withdraw' && unit.route && !unit.route.reaches)));
  if (stranded.length) {
    if (!(colony.rescueAt > colony.time)) {
      colony.rescueAt = colony.time + 30;
      idle[0].mission = null;
      if (!orderBoard(colony, stranded, idle[0]).error) colony.lastAction = 'Picking up stranded troops';
    }
    return;
  }
  if (colony.landingAt > colony.time) return;
  // Win the water first: a landing party would be lost if the rival's fleet can still contest the crossing.
  const strength = landStrength(colony);
  const rival = wars.filter((other) => !other.defeat && strength > landStrength(other) * (1.2 - colony.personality.aggression * 0.4)
    && seaStrength(other) <= seaStrength(colony) * (0.7 + colony.personality.aggression * 0.4) + 20
    && !intrudingUnits(other, country).some(isGround)).sort((a, b) => distance(a.home, colony.home) - distance(b.home, colony.home))[0];
  if (!rival) return;
  // Part of the army goes by sea; the rest keeps the front at home or attacks overland.
  const reserve = colony.units.filter((unit) => isMilitary(unit) && isGround(unit) && !unit.landed
    && (!unit.order || unit.order.patrol || unit.order.muster) && unit.health > UNITS[unit.type].health * 0.7 && territoryOwner(world, unit) === country);
  if (reserve.length < LANDING_PARTY + 2) return;
  colony.landingAt = colony.time + 120;
  if (!landingGoal(colony, idle[0], rival)) { colony.landingAt = colony.time + 300; return; }
  let party = reserve.sort((a, b) => distance(a, idle[0]) - distance(b, idle[0])).slice(0, Math.ceil(reserve.length * (outOfReach(colony, rival) ? 0.8 : 0.6)));
  for (const ship of idle.slice(0, 2)) {
    if (party.length < LANDING_PARTY - 1 || orderBoard(colony, party, ship).error) break;
    ship.mission = rival.country;
    party = party.filter((unit) => unit.order?.kind !== 'board');
    colony.lastAction = `Embarking troops for ${rival.name}`;
  }
}

// Where to put troops ashore: beside a structure, preferably one that no towers cover, that a beach can be reached from.
function landingGoal(colony, ship, rival) {
  const guns = rival.buildings.filter((building) => BUILDINGS[building.type].combat && building.progress === 1 && building.health > 0);
  const danger = (site) => guns.filter((gun) => distance(gun, site) < BUILDINGS[gun.type].combat.range + 6).length;
  const sites = rival.buildings.filter((building) => building.health > 0 && !['wall', 'shipyard', 'citadel'].includes(building.type)
    && !colony.world.isWater(building.x, building.z) && territoryOwner(colony.world, building) === rival.country && distance(building, rival.home) < 90)
    .map((building) => ({ building, score: danger(building) * 25 + distance(building, rival.home) * 0.6 + distance(building, ship) * 0.1 }))
    .sort((a, b) => a.score - b.score).slice(0, 3);
  for (const { building } of sites) {
    const goal = clearGround(colony.world, building);
    if (goal && findLanding(colony, ship, goal, goal)) return goal;
  }
  return null;
}

// Whether a landing force or a squadron is on its way to a rival.
const expeditionUnderway = (colony, rival) => colony.units.some((unit) => unit.health > 0
  && ((unit.mission === rival && unit.cargo?.length) || (unit.order?.campaign && unit.order.target.factionId === rival)));

// A free spot of open water near a point, away from the spots already taken.
function moorage(world, type, point, taken = [], start = 0) {
  const clearance = unitClearance(type);
  for (let ring = start; ring <= start + 40; ring += 2.5) {
    const count = Math.max(1, Math.round(ring * 1.6));
    for (let step = 0; step < count; step++) {
      const angle = step / count * Math.PI * 2;
      const spot = { x: point.x + Math.cos(angle) * ring, z: point.z + Math.sin(angle) * ring };
      if (canTravelAt(world, type, spot) && world.shoreDistance(spot.x, spot.z) < -clearance && world.navigation.inBounds(spot)
        && !taken.some((other) => distance(other, spot) < clearance + 2.5) && !world.navigation.intersects(spot, spot, clearance)) return spot;
    }
  }
  return null;
}

const SQUADRON_REACH = 70;
const INTERCEPT_REACH = 160;
const slowest = (units) => Math.min(...units.map((unit) => UNITS[unit.type].speed));

// Commands the warships: guard convoys, chase raiders out of home waters, and sail as a squadron against enemy ships and coasts.
function planNavy(colony) {
  const fleet = colony.units.filter((unit) => isWarship(unit) && unit.health > 0);
  if (!fleet.length) return;
  const { world, country, diplomacy } = colony;
  const harbor = colony.buildings.find((building) => building.type === 'shipyard' && building.health > 0);
  const wars = atWarWith(colony).filter((rival) => !rival.defeat);
  const mends = colony.research.has('fieldRepair');
  const share = (ship) => ship.health / UNITS[ship.type].health;
  const taken = [];
  const sendHome = (ships, text) => {
    for (const ship of ships) {
      const spot = moorage(world, ship.type, harbor, taken, 6);
      if (!spot) continue;
      taken.push(spot);
      setUnitOrder(ship, { kind: 'move', ...spot, patrol: true });
      if (text) colony.lastAction = text;
    }
  };
  const fighting = (ship) => ['attack', 'attackMove'].includes(ship.order?.kind);
  // Only ships that can be mended are worth pulling out of a fight.
  if (harbor && mends) sendHome(fleet.filter((ship) => fighting(ship) && share(ship) < 0.35), 'Pulling damaged warships back for repairs');
  const fit = fleet.filter((ship) => !mends || share(ship) > (fighting(ship) ? 0.35 : 0.7));
  const idle = () => fit.filter((ship) => !ship.order || ship.order.patrol);

  const enemies = wars.flatMap((rival) => rival.units.filter((unit) => unit.health > 0 && !outOfGunRange(colony, unit)));
  const raiders = enemies.filter((unit) => !isAir(unit) && (isNaval(unit) || isMilitary(unit)) && territoryOwner(world, unit) === country
    && withinGunRangeOfWater(world, unit, UNITS.gunboat.combat.range));
  for (const ship of fit) {
    if (ship.order && !ship.order.patrol && !(ship.order.campaign && distance(ship, ship.order.target) > 60)) continue;
    const near = raiders.filter((unit) => distance(ship, unit) < INTERCEPT_REACH);
    if (!near.length) continue;
    // Loaded transports first: stopping one stops everybody aboard.
    const urgency = (unit) => distance(ship, unit) - (unit.cargo?.length ? 40 : isNaval(unit) ? 20 : 0);
    const target = near.reduce((best, unit) => urgency(unit) < urgency(best) ? unit : best);
    // Meet a stronger squadron together under the guns at home, not one ship after another.
    const foes = combinedStrength(raiders.filter((unit) => distance(unit, target) < 30));
    const friends = combinedStrength(fit.filter((other) => distance(other, ship) < 45));
    if (foes > friends * 1.7 && distance(ship, target) > 20) continue;
    setUnitOrder(ship, { kind: 'attack', target });
    colony.lastAction = 'Intercepting raiders in home waters';
  }

  const convoy = colony.units.find((ship) => ship.order?.kind === 'unload' && ship.order.landed && ship.cargo.length);
  if (convoy) {
    // Take up positions off the beach before the troops arrive.
    const escorts = idle().filter((ship) => distance(ship, convoy.order) > 45 && !(ship.escortAt > colony.time));
    const pace = escorts.length ? slowest(escorts) : 0;
    const positions = [convoy.order];
    for (const ship of escorts) {
      const spot = moorage(world, ship.type, convoy.order, positions, 5);
      if (!spot) continue;
      positions.push(spot);
      ship.escortAt = colony.time + 30;
      setUnitOrder(ship, { kind: 'attackMove', ...spot, pace, escort: convoy.order.landed });
      colony.lastAction = 'Escorting a landing force';
    }
    return;
  }

  const campaigning = fit.filter((ship) => ship.order?.campaign);
  if (campaigning.length && harbor) {
    // Break off when guns ashore and afloat clearly outmatch what is left of the squadron.
    const [flagship] = campaigning;
    const guns = wars.flatMap((rival) => [...rival.units, ...rival.buildings.filter((building) => building.progress === 1 && BUILDINGS[building.type].combat)])
      .filter((enemy) => enemy.health > 0 && distance(enemy, flagship) < 20);
    const threat = guns.reduce((sum, gun) => {
      const weapon = (UNITS[gun.type] ?? BUILDINGS[gun.type]).combat;
      return sum + (weapon && withinGunRangeOfWater(world, gun, weapon.range) ? gun.health / 12 + weapon.damage / weapon.cooldown : 0);
    }, 0);
    if (threat > combinedStrength(campaigning) * (1.6 + colony.personality.aggression * 0.6)) {
      sendHome(campaigning, 'Breaking off a naval attack');
      colony.sailAt = colony.time + 90;
      return;
    }
  }

  const rested = !(colony.sailAt > colony.time);
  const ready = idle();
  if (wars.length && ready.length && rested) {
    const [flagship] = campaigning;
    const joiners = flagship ? ready.filter((ship) => distance(ship, flagship) < SQUADRON_REACH) : [];
    if (joiners.length) {
      for (const ship of joiners) if (reachableBySea(colony, ship, flagship.order.target)) setUnitOrder(ship, { ...flagship.order });
    } else if (!flagship) {
      const company = (lead) => ready.filter((ship) => distance(ship, lead) < SQUADRON_REACH);
      const squadron = ready.map(company).reduce((best, group) => group.length > best.length ? group : best);
      const target = navalObjective(colony, squadron, wars);
      if (target) {
        for (const ship of squadron) setUnitOrder(ship, { kind: 'attack', target, campaign: true, pace: slowest(squadron) });
        colony.lastAction = `Sending a squadron against ${colony.factions.get(target.factionId).name}`;
      }
    }
  }
  if (!harbor) return;
  // Whoever has nothing to do lies off the Shipyard, except ships that are part of a border dispute.
  sendHome(idle().filter((ship) => {
    const owner = territoryOwner(world, ship);
    return !ship.order && distance(ship, harbor) > 24 && !(owner && owner !== country && diplomacy.between(country, owner)?.incident);
  }));
}

const STRIKE_REACH = 420;
const airborneGuns = (rival) => [...rival.buildings.filter((building) => building.progress === 1), ...rival.units]
  .filter((entity) => entity.health > 0 && (UNITS[entity.type] ?? BUILDINGS[entity.type]).combat?.air);
// How many hit points per second aircraft would face over a spot.
function flakOver(guns, spot) {
  return guns.reduce((sum, gun) => {
    const weapon = (UNITS[gun.type] ?? BUILDINGS[gun.type]).combat;
    return distance(gun, spot) < weapon.range + (UNITS[gun.type] ? 5 : 2) ? sum + weapon.damage * (weapon.versus?.air ?? 1) / weapon.cooldown : sum;
  }, 0);
}

// Commands the aircraft: fighters meet intruders, and strike planes hit whatever the enemy left without air defense.
function planAir(colony) {
  const wing = colony.units.filter((unit) => isAir(unit) && isMilitary(unit) && unit.health > 0);
  if (!wing.length) return;
  const { country, world } = colony;
  const airfield = colony.buildings.find((building) => building.type === 'airfield' && building.progress === 1 && building.health > 0);
  const base = airfield ?? colony.buildings[0];
  const wars = atWarWith(colony).filter((rival) => !rival.defeat);
  const share = (unit) => unit.health / UNITS[unit.type].health;
  const land = (units, text) => {
    for (const unit of units) {
      const angle = unit.id * 2.4;
      setUnitOrder(unit, { kind: 'move', patrol: true, x: clamp(base.x + Math.cos(angle) * 4.5, MAP_MIN_X, MAP_MAX_X - 1), z: clamp(base.z + Math.sin(angle) * 4.5, MAP_MIN_Z, MAP_MAX_Z - 1) });
      if (text) colony.lastAction = text;
    }
  };
  const busy = (unit) => ['attack', 'attackMove'].includes(unit.order?.kind);
  if (airfield) land(wing.filter((unit) => busy(unit) && share(unit) < 0.45), 'Bringing damaged aircraft home');
  const idle = (unit) => (!unit.order || unit.order.patrol) && (!airfield || share(unit) > 0.8);
  const fighters = wing.filter((unit) => unit.type === 'interceptor');
  const strikers = wing.filter((unit) => unit.type !== 'interceptor');

  const hostile = wars.flatMap((rival) => rival.units.filter((unit) => isAir(unit) && unit.health > 0));
  const intruders = hostile.filter((unit) => territoryOwner(world, unit) === country);
  for (const fighter of fighters.filter((unit) => idle(unit) && intruders.length)) {
    const target = intruders.reduce((best, unit) => distance(unit, fighter) < distance(best, fighter) ? unit : best);
    setUnitOrder(fighter, { kind: 'attack', target });
    colony.lastAction = 'Scrambling Interceptors';
  }

  const guns = wars.flatMap(airborneGuns);
  const striking = strikers.filter((unit) => unit.order?.strike);
  if (striking.length) {
    // Turn away from defenses that were moved in or missed.
    const { target } = striking[0].order;
    if (flakOver(guns, target) > strikeTolerance(colony, striking)) {
      land([...striking, ...fighters.filter((unit) => unit.order?.escortStrike)], 'Calling off an air strike');
      colony.strikeAt = colony.time + 45;
    }
    return;
  }
  const ready = strikers.filter(idle);
  const aloft = ready.length > 0 && ready.some((unit) => distance(unit, base) > 25);
  if (wars.length && ready.length >= (aloft ? 2 : 3) && !(colony.strikeAt > colony.time)) {
    const target = strikeObjective(colony, ready, wars, guns, aloft ? 50 : STRIKE_REACH);
    if (target) {
      const pace = Math.min(...ready.map((unit) => UNITS[unit.type].speed));
      for (const unit of ready) setUnitOrder(unit, { kind: 'attack', target, strike: true, pace });
      for (const unit of fighters.filter(idle)) setUnitOrder(unit, { kind: 'attackMove', x: target.x, z: target.z, pace, escortStrike: true });
      colony.lastAction = `Launching an air strike on ${colony.factions.get(target.factionId).name}`;
      return;
    }
    colony.strikeAt = colony.time + 20;
  }
  land(wing.filter((unit) => !unit.order && distance(unit, base) > 14));
}

const strikeTolerance = (colony, planes) => planes.reduce((sum, unit) => sum + unit.health, 0) * (0.05 + colony.personality.risk * 0.07);

// The most valuable enemy target that is not covered by enough guns to stop the strike.
function strikeObjective(colony, planes, wars, guns, reach) {
  const [lead] = planes;
  const bombers = planes.filter((unit) => unit.type === 'bomber').length;
  const limit = strikeTolerance(colony, planes);
  let best = null;
  let bestScore = -Infinity;
  for (const rival of wars) {
    for (const target of [...rival.buildings, ...rival.units]) {
      if (target.health <= 0 || isAir(target) || target.type === 'wall' || target.citadel || !mayPursue(colony, target) || distance(lead, target) > reach) continue;
      const structure = target.progress !== undefined;
      // Gunships barely scratch structures, so without bombers they hunt units.
      if (structure && !bombers || (target.type === 'command' && target.health < 1)) continue;
      const worth = structure ? target.type === 'command' ? 1 : BUILDINGS[target.type].deposit ? 3 : BUILDINGS[target.type].trains ? 2.4 : BUILDINGS[target.type].combat ? 1.2 : 2
        : target.cargo?.length ? 4.5 : target.type === 'siege' ? 3.2 : target.type === 'rover' ? 2.6 : isMilitary(target) ? 1.4 : 1;
      const danger = flakOver(guns, target);
      if (danger > limit) continue;
      const score = worth * (structure ? 0.6 + bombers / planes.length : 1.4 - bombers / planes.length) - danger / limit * 2 - distance(lead, target) / 220;
      if (score > bestScore) { best = target; bestScore = score; }
    }
  }
  return best;
}

function reachableBySea(colony, ship, target, range = UNITS[ship.type].combat.range) {
  const { world } = colony;
  const pass = borderPass(colony, null, true);
  const allowed = (point) => canTravelAt(world, ship.type, point) && pass(point);
  return world.navigation.route(ship, target, unitClearance(ship.type), range - 0.1, allowed,
    (point) => world.navigation.clearShot(point, target), null, true).reaches;
}

// What a squadron should go for next: enemy ships and yards before other structures along the coast.
function navalObjective(colony, squadron, wars) {
  const { world } = colony;
  const lead = squadron.reduce((best, ship) => unitClearance(ship.type) > unitClearance(best.type) ? ship : best);
  const strength = combinedStrength(squadron);
  const range = Math.min(...squadron.map((ship) => UNITS[ship.type].combat.range));
  const options = [];
  for (const rival of wars) {
    const opposing = seaStrength(rival);
    if (squadron.length < (opposing ? 3 : 2) || strength < opposing * (1.15 - colony.personality.aggression * 0.35)) continue;
    const landed = colony.units.filter((unit) => unit.landed === rival.country);
    for (const target of [...rival.units.filter(isNaval), ...rival.buildings]) {
      if (target.health <= 0 || target.type === 'wall' || target.citadel || outOfGunRange(colony, target) || !mayPursue(colony, target)
        || !withinGunRangeOfWater(world, target, range)) continue;
      let score = distance(lead, target) / 200;
      if (isNaval(target)) score += target.cargo?.length ? 0 : isMilitary(target) ? 0.2 : 0.5;
      else score += target.type === 'shipyard' ? 0.3 : target.type === 'command' ? 0.9 : 1.1;
      // Fire support for troops ashore.
      if (landed.some((unit) => distance(unit, target) < 30)) score -= 0.8;
      options.push({ target, score });
    }
  }
  options.sort((a, b) => a.score - b.score);
  for (const { target } of options.slice(0, 4)) {
    if (reachableBySea(colony, lead, target, range)) return target;
    markOutOfGunRange(colony, target);
  }
  return null;
}

// Open dry ground beside a building, where vehicles can start and end a route.
function clearGround(world, building) {
  const reach = buildingFootprint(building).radius + unitClearance('vanguard') + 1;
  for (let ring = 0; ring < 5; ring++) {
    for (let step = 0; step < 16; step++) {
      const angle = step * Math.PI / 8;
      const point = { x: building.x + Math.cos(angle) * (reach + ring * 1.5), z: building.z + Math.sin(angle) * (reach + ring * 1.5) };
      if (canTravelAt(world, 'vanguard', point) && !world.navigation.intersects(point, point, unitClearance('vanguard'))) return point;
    }
  }
  return null;
}

// Where the road to a rival first enters its land, keeping out of everybody else's.
function borderCrossing(colony, unit, rival, goal = rival.home, range = 12) {
  const { world, country } = colony;
  const naval = isNaval(unit);
  const pass = borderPass(colony, { intentFaction: rival.country }, naval);
  const allowed = (point) => {
    if (naval) return canTravelAt(world, unit.type, point) && pass(point);
    const owner = territoryOwner(world, point);
    return canTravelAt(world, unit.type, point) && (!owner || owner === country || owner === rival.country);
  };
  const { points, reaches } = world.navigation.route(unit, goal, unitClearance(naval ? unit.type : 'vanguard'), range, allowed, null, null, naval);
  if (!reaches) return null;
  let from = unit;
  for (const to of points) {
    const steps = Math.max(1, Math.ceil(distance(from, to)));
    for (let step = 1; step <= steps; step++) {
      const point = { x: from.x + (to.x - from.x) * step / steps, z: from.z + (to.z - from.z) * step / steps };
      if (territoryOwner(world, point) === rival.country) return point;
    }
    from = to;
  }
  return null;
}

// Keeps a rover on hand to patch up any structure that has taken real damage.
function planRepairs(colony) {
  const repairing = new Set(colony.units.filter((unit) => unit.order?.kind === 'repair').map((unit) => unit.order.building));
  const damaged = colony.buildings.filter((building) => building.progress === 1 && building.type !== 'wall'
    && building.health > 0 && building.health < maxBuildingHealth(building) * 0.7 && !repairing.has(building))
    .sort((a, b) => (b.type === 'command') - (a.type === 'command') || a.health / maxBuildingHealth(a) - b.health / maxBuildingHealth(b))[0];
  if (!damaged) return;
  const rover = colony.units.filter((unit) => unit.type === 'rover' && unit.health > 0 && unit.order?.kind !== 'build')
    .sort((a, b) => distance(a, damaged) - distance(b, damaged))[0];
  if (!rover) return;
  setUnitOrder(rover, { kind: 'repair', building: damaged });
  colony.lastAction = `Repairing ${BUILDINGS[damaged.type].name}`;
}

function towerSite(colony) {
  const command = colony.buildings[0];
  const rivals = [...colony.knownFactions].map((id) => colony.factions.get(id)).filter((rival) => rival && !rival.defeat);
  const threat = rivals.sort((a, b) => distance(a.home, command) - distance(b.home, command))[0];
  const facing = threat ? Math.atan2(threat.home.z - command.z, threat.home.x - command.x) : 0;
  for (const radius of [7, 9.5, 12]) {
    for (let step = 0; step < 12; step++) {
      const angle = facing + (step % 2 ? 1 : -1) * Math.ceil(step / 2) * 0.55;
      const site = buildingSite(colony, 'tower', { x: command.x + Math.cos(angle) * radius, z: command.z + Math.sin(angle) * radius });
      if (!site.error) return site;
    }
  }
  return null;
}

// Covers the largest unprotected cluster of buildings with flak once a neighbour has combat aircraft.
function buildFlak(colony, rovers) {
  const threat = rivalWing(colony);
  const guns = colony.buildings.filter((building) => building.type === 'flak');
  if (!threat || guns.length >= Math.min(4, 1 + Math.ceil(threat / 3)) || guns.some((gun) => gun.progress < 1) || !canAfford(colony, BUILDINGS.flak.cost)) return false;
  const reach = BUILDINGS.flak.combat.range - 2;
  const exposed = colony.buildings.filter((building) => building.health > 0 && building.type !== 'wall' && !guns.some((gun) => distance(gun, building) < reach));
  const cover = (centre) => exposed.filter((building) => distance(building, centre) < reach).length;
  const spots = exposed.filter((building) => !(outOfReach(colony, building))).sort((a, b) => cover(b) - cover(a)).slice(0, 3);
  for (const centre of spots) {
    for (let step = 0; step < 24; step++) {
      const angle = step * Math.PI / 6;
      const radius = buildingFootprint(centre).radius + (step < 12 ? 2.6 : 5);
      const site = buildingSite(colony, 'flak', { x: centre.x + Math.cos(angle) * radius, z: centre.z + Math.sin(angle) * radius });
      if (site.error || colony.blockedSites?.some((blocked) => distance(blocked, site) < 3)) continue;
      if (orderBuilding(colony, 'flak', site, rovers.slice(0, 2))) return false;
      colony.lastAction = 'Building a Flak Turret';
      return true;
    }
  }
  return false;
}

// Threatened or mature colonies upgrade Command and ring it with Defense Towers.
function planDefenses(colony, rovers, threatened) {
  const command = colony.buildings[0];
  const tier = command.tier ?? 1;
  const mature = colony.time > 900;
  if (tier >= 2 && rovers.length && buildFlak(colony, rovers)) return;
  if (!threatened && !mature) return;
  if (tier < 2 && !command.upgrade && canAfford(colony, COMMAND_TIERS[2].cost)) {
    if (!orderCommandUpgrade(colony)) colony.lastAction = 'Upgrading Command to Tier II';
    return;
  }
  if (tier < 2 || !rovers.length) return;
  const towers = colony.buildings.filter((building) => building.type === 'tower');
  const wanted = (threatened ? 2 : 1) + (colony.personality.military > 0.75 ? 1 : 0);
  if (towers.length >= wanted || towers.some((tower) => tower.progress < 1) || !canAfford(colony, BUILDINGS.tower.cost)) return;
  const site = towerSite(colony);
  if (site && !orderBuilding(colony, 'tower', site, rovers.slice(0, 2))) colony.lastAction = 'Building a Defense Tower';
}

function planColony(colony) {
  if (colony.time < colony.nextDecision) return;
  colony.nextDecision = colony.time + 2;
  const command = colony.buildings[0];
  if (command.health <= 0) {
    const rovers = colony.units.filter((unit) => unit.type === 'rover');
    if (!rovers.some((unit) => unit.order?.kind === 'repair' && unit.order.building === command)) {
      const rover = rovers.sort((a, b) => distance(a, command) - distance(b, command))[0];
      if (rover) {
        setUnitOrder(rover, { kind: 'repair', building: command });
        colony.lastAction = 'Repairing Command';
      }
    }
    planNavy(colony);
    planAir(colony);
    planMilitary(colony);
    return;
  }
  abandonBlockedOrders(colony);
  const rates = production(colony);
  const builders = colony.units.filter((unit) => unit.type === 'rover' && !['build', 'repair'].includes(unit.order?.kind));
  const threatened = colony.diplomacy.incidentsFor(colony.country).some(({ incident }) => incident.defender === colony.country)
    || colony.diplomacy.warCount(colony.country) > 0;
  planRepairs(colony);
  planDefenses(colony, builders, threatened);
  planIndustry(colony, rates, builders);
  planResearch(colony, threatened);
  claimRelays(colony, builders.filter((unit) => unit.order?.kind !== 'build'));
  clearGroves(colony, builders);
  sendIdleRovers(colony);
  planRecruits(colony, rates, threatened);
  planLandings(colony);
  planNavy(colony);
  planAir(colony);
  planMilitary(colony);
  for (const unit of colony.units) {
    if (unit.type === 'rover' || unit.order || unit.landed || !isGround(unit)) continue;
    // Scouts range steadily farther from home, then tour the other landing zones until every rival has been met.
    if (unit.type === 'scout' && colony.time > 270 && colony.knownFactions.size < colony.factions.size - 1) {
      const stops = colony.world.sectors.filter((sector) => distance(sector.home, colony.home) > 1)
        .sort((a, b) => distance(a.home, colony.home) - distance(b.home, colony.home));
      colony.scoutStop = (colony.scoutStop ?? -1) + 1;
      const stop = stops[colony.scoutStop % stops.length].home;
      const angle = unit.id + colony.scoutStop;
      const lookout = { x: stop.x + Math.cos(angle) * 11, z: stop.z + Math.sin(angle) * 11 };
      if (canTravelAt(colony.world, unit.type, lookout)) { setUnitOrder(unit, { kind: 'move', ...lookout, patrol: true }); continue; }
    }
    const radius = unit.type === 'scout' ? Math.min(MAP_MAX_X * 0.9, 22 + Math.max(0, colony.time - 90) * 0.35) : 10;
    const angle = Math.floor(colony.time / (unit.type === 'scout' ? 9 : 2)) * (unit.type === 'scout' ? 0.9 : 1) + unit.id * 2.4;
    const point = { x: clamp(colony.home.x + Math.cos(angle) * radius, MAP_MIN_X, MAP_MAX_X),
      z: clamp(colony.home.z + Math.sin(angle) * radius, MAP_MIN_Z, MAP_MAX_Z) };
    if (!canTravelAt(colony.world, unit.type, point) || colony.world.navigation.intersects(point, point, unitClearance(unit.type))) continue;
    if (isMilitary(unit) && crossesTerritory(colony.world, unit, point,
      (id) => id && id !== colony.country && !colony.diplomacy.canAttack(colony.country, id))) continue;
    setUnitOrder(unit, { kind: 'move', ...point, patrol: true });
  }
}

export function surveyFaction(state, id) {
  if (state.sightings.has(id)) state.surveyedFactions.set(id, state.time + CONTACT_SURVEY_TIME);
}

export function updateGame(state, dt, shots) {
  const time = state.time + dt;
  for (const colony of state.factions.values()) {
    colony.time = time;
    checkDefeat(colony);
  }
  state.diplomacy.advance(time);
  for (const colony of state.factions.values()) if (!colony.defeat) progressOrders(colony, dt);
  advanceDiplomaticAI(state.diplomacy);
  for (const colony of state.factions.values()) if (!colony.defeat) progressCombat(colony, dt, shots);
  progressWildlife(state, dt);
  contestRelays(state, dt);
  for (const colony of state.factions.values()) {
    checkDefeat(colony);
    if (colony.defeat) continue;
    advanceColony(colony, dt);
    if (colony.controller === 'ai') planColony(colony);
  }
  for (const colony of state.factions.values()) if (!colony.defeat) discoverContacts(colony);
  recordHistory(state);
  checkVictory(state);
  const shells = state.world.shells;
  if (shells.some((shell) => time - shell.fired >= shell.duration + 0.16)) {
    state.world.shells = shells.filter((shell) => time - shell.fired < shell.duration + 0.16);
  }
  const remains = state.world.unitRemains;
  let expired = 0;
  while (remains[expired]?.expiresAt <= time) expired++;
  if (expired) remains.splice(0, expired);
}

// Troops holding the ground around an enemy relay knock it out; a rover must then capture it afresh.
function contestRelays(state, dt) {
  for (const relay of state.world.outposts) {
    const owner = relay.owner && state.factions.get(relay.owner);
    if (!owner) continue;
    const present = (colony) => colony.units.some((unit) => unit.health > 0 && isMilitary(unit) && !isAir(unit) && distance(unit, relay) < RELAY_RAID.radius);
    const raider = atWarWith(owner).find(present);
    if (!raider || present(owner)) { relay.raid = Math.max(0, (relay.raid ?? 0) - dt); continue; }
    if (!relay.raid) log(owner, `${relay.name} is under attack by ${raider.name}.`);
    relay.raid = (relay.raid ?? 0) + dt;
    if (relay.raid < RELAY_RAID.time) continue;
    relay.raid = 0;
    relay.owner = null;
    log(owner, `${relay.name} lost to ${raider.name}.`);
    log(raider, `${owner.name}'s ${relay.name} knocked out. Send a rover to capture it.`);
  }
}

// Samples every colony so the end-of-game report can chart the whole match.
function recordHistory(state) {
  if (state.time < (state.nextSample ?? 0)) return;
  state.nextSample = state.time + HISTORY_INTERVAL;
  for (const colony of state.factions.values()) {
    colony.history.push({ time: state.time, army: colony.defeat ? 0 : Math.round(fieldStrength(colony)),
      economy: colony.defeat ? 0 : colony.buildings.filter((building) => building.progress === 1 && building.health > 0).length });
  }
}

// Two ways to win: outlast every rival, or bring all surviving colonies into a lasting friendship.
export function victoryProgress(state) {
  const rivals = [...state.factions.values()].filter((faction) => faction !== state);
  const surviving = rivals.filter((faction) => !faction.defeat);
  const friends = surviving.filter((faction) => [STANCE.FRIENDLY, STANCE.ALLIED].includes(state.diplomacy.between(state.country, faction.country).state));
  return { rivals: rivals.length, surviving: surviving.length, defeated: rivals.length - surviving.length, friends: friends.length,
    accordHeld: state.accordSince === undefined ? 0 : state.time - state.accordSince };
}

function checkVictory(state) {
  if (state.victory || state.defeat || state.factions.size < 2) return;
  const { surviving, friends } = victoryProgress(state);
  if (!surviving) {
    state.victory = { kind: 'conquest', time: state.time };
    log(state, 'Every rival colony has fallen. The planet is yours.');
    return;
  }
  if (friends < surviving) { state.accordSince = undefined; return; }
  if (state.accordSince === undefined) {
    state.accordSince = state.time;
    log(state, `Every surviving colony is friendly. Keep the peace for ${ACCORD_HOLD_TIME / 60} minutes to sign the Planetary Accord.`);
  } else if (state.time - state.accordSince >= ACCORD_HOLD_TIME) {
    state.victory = { kind: 'accord', time: state.time };
    log(state, 'The Planetary Accord has been signed. The colonies will share this world.');
  }
}

function discoverContacts(state) {
  let sources;
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  const visible = (point) => {
    if (!sources) {
      sources = sightSources(state);
      for (const source of sources) {
        const radius = visionRadius(source);
        left = Math.min(left, source.x - radius);
        right = Math.max(right, source.x + radius);
        top = Math.min(top, source.z - radius);
        bottom = Math.max(bottom, source.z + radius);
      }
    }
    return point.x >= left && point.x <= right && point.z >= top && point.z <= bottom && inSight(point, sources);
  };
  for (const foreign of state.factions.values()) {
    if (foreign === state || foreign.defeat || state.sightings.has(foreign.country)) continue;
    if (!foreign.buildings.some((building) => !isBlueprint(building) && visible(building)) && !foreign.units.some(visible)) continue;
    state.sightings.add(foreign.country);
    state.knownFactions.add(foreign.country);
    foreign.knownFactions.add(state.country);
    state.contacts++;
    log(state, `First contact with ${foreign.name}. Diplomatic channels are open.`);
  }
  if (state.country !== state.world.localFaction) return;
  for (const outpost of state.world.outposts) {
    if (outpost.discovered || !visible(outpost)) continue;
    outpost.discovered = true;
    state.contacts++;
    log(state, outpost.relay ? `${outpost.name} found. Right-click it with a rover to capture it.`
      : `First contact established with ${outpost.name}.`);
  }
}

export function missionProgress(state) {
  const built = (type) => state.buildings.some((building) => building.type === type && building.progress === 1);
  return [state.gathered.metal >= 10 && state.gathered.biomass >= 10,
    built('mine') && built('solar'), built('habitat') && built('farm'), state.recruited > 0, state.contacts > 0];
}
