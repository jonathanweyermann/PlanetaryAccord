import { createGame } from './world.mjs';

// A colony is saved as the difference from a fresh game with the same seed. World generation is deterministic, so
// terrain, helper functions and everything else that never changed is rebuilt on load instead of being stored.
const SAVE_VERSION = 1;
const origins = new WeakMap();
const isReference = (value) => typeof value === 'function' || (typeof value === 'object' && value !== null);

function contents(object) {
  if (typeof object === 'function') return [];
  if (ArrayBuffer.isView(object)) return object.slice();
  if (object instanceof Map) return [...object].flat();
  if (object instanceof Set || Array.isArray(object)) return [...object];
  return Object.entries(object).flat();
}

// Visits everything reachable from the roots in a stable order.
function walk(roots, visit) {
  const found = new Set(roots);
  for (const object of found) {
    const items = contents(object);
    visit(object, items);
    if (!ArrayBuffer.isView(object)) for (const item of items) if (isReference(item)) found.add(item);
  }
  return found;
}

// Remembers how a new game started out. Call before the first update.
function trackOrigins(game) {
  const list = [];
  const index = new Map();
  walk([game], (object, items) => { index.set(object, list.length); list.push({ object, items }); });
  origins.set(game, { list, index });
  return list;
}

export function newGame(seed, options = {}) {
  const game = createGame(seed, options);
  trackOrigins(game);
  return game;
}

const unchanged = (before, now) => before.length === now.length && before.every((item, index) => Object.is(item, now[index]));

export function saveGame(game, options = {}, extras = {}) {
  const origin = origins.get(game);
  if (!origin) throw new Error('Only games started with newGame can be saved.');
  const ids = new Map();
  const pending = new Map();
  let next = origin.list.length;
  walk([game, extras], (object, items) => {
    if (object === extras) return;
    const start = origin.index.get(object);
    if (start === undefined) {
      if (typeof object === 'function') throw new Error(`A function was added to the game state: ${object.name || 'anonymous'}`);
      ids.set(object, next++);
      pending.set(object, items);
    } else {
      ids.set(object, start);
      if (!unchanged(origin.list[start].items, items)) pending.set(object, items);
    }
  });
  const encode = (value) => {
    if (isReference(value)) return [ids.get(value)];
    if (value === undefined) return ['undefined'];
    return typeof value === 'number' && !Number.isFinite(value) || Object.is(value, -0) ? ['number', Object.is(value, -0) ? '-0' : String(value)] : value;
  };
  const records = [...pending].map(([object, items]) => {
    const id = ids.get(object);
    if (ArrayBuffer.isView(object)) return [id, object.constructor.name, [...object]];
    const type = object instanceof Map ? 'Map' : object instanceof Set ? 'Set' : Array.isArray(object) ? 'Array' : 'Object';
    const prototype = Object.getPrototypeOf(object);
    if (type === 'Object' && !origin.index.has(object) && prototype !== Object.prototype && prototype !== null) {
      throw new Error(`Cannot save a ${prototype.constructor.name}.`);
    }
    return [id, type, items.map(encode)];
  });
  return JSON.stringify({ version: SAVE_VERSION, seed: game.world.seed, options,
    origins: origin.list.length, extras: Object.fromEntries(Object.entries(extras).map(([key, value]) => [key, encode(value)])), records });
}

const TYPED_ARRAYS = { Uint8Array, Uint8ClampedArray, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array, Float32Array, Float64Array };

export function loadGame(text) {
  const save = JSON.parse(text);
  if (save.version !== SAVE_VERSION) throw new Error('This save comes from another version of the game.');
  const game = newGame(save.seed, save.options);
  const { list } = origins.get(game);
  // Balance or map changes alter what a fresh game contains, and a save cannot be applied on top of that.
  if (list.length !== save.origins) throw new Error('This save comes from another version of the game.');
  const objects = new Map(list.map(({ object }, id) => [id, object]));
  for (const [id, type, items] of save.records) {
    if (objects.has(id)) continue;
    objects.set(id, type === 'Map' ? new Map() : type === 'Set' ? new Set() : type === 'Array' ? []
      : type === 'Object' ? {} : new TYPED_ARRAYS[type](items.length));
  }
  const decode = (value) => {
    if (!Array.isArray(value)) return value;
    if (value[0] === 'undefined') return undefined;
    return value[0] === 'number' ? Number(value[1]) : objects.get(value[0]);
  };
  // Originals are refilled in place because the world's own functions still point at them.
  for (const [id, type, items] of save.records) {
    const object = objects.get(id);
    if (TYPED_ARRAYS[type]) { object.set(items); continue; }
    const values = items.map(decode);
    if (type === 'Array') {
      object.length = 0;
      for (const value of values) object.push(value);
    } else if (type === 'Set') {
      object.clear();
      for (const value of values) object.add(value);
    } else if (type === 'Map') {
      object.clear();
      for (let index = 0; index < values.length; index += 2) object.set(values[index], values[index + 1]);
    } else {
      const next = new Map();
      for (let index = 0; index < values.length; index += 2) next.set(values[index], values[index + 1]);
      for (const key of Object.keys(object)) if (!next.has(key)) delete object[key];
      for (const [key, value] of next) if (!Object.is(object[key], value) || !Object.hasOwn(object, key)) object[key] = value;
    }
  }
  return { game, options: save.options, extras: Object.fromEntries(Object.entries(save.extras).map(([key, value]) => [key, decode(value)])) };
}

// A long game takes about half a megabyte, so saves live in IndexedDB rather than the small localStorage.
function store(mode, work) {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('planetary-accord', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('saves');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const database = opening.result;
      const transaction = database.transaction('saves', mode);
      const request = work(transaction.objectStore('saves'));
      transaction.oncomplete = () => { database.close(); resolve(request.result); };
      transaction.onerror = transaction.onabort = () => { database.close(); reject(transaction.error); };
    };
  });
}

export const writeSave = (slot, game, text) =>
  store('readwrite', (saves) => saves.put({ seed: game.world.seed, time: game.time, savedAt: Date.now(), text }, slot));

export async function latestSave() {
  const saves = await store('readonly', (box) => box.getAll());
  return saves.sort((a, b) => b.savedAt - a.savedAt)[0] ?? null;
}
