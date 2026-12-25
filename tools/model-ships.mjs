// Rebuild the packed runtime ship and aircraft meshes from their Forma sources.
// Run with forma-3d available to Node, or pass the path to its lib/index.mjs.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const source = process.argv[2] ? pathToFileURL(resolve(process.argv[2])) : 'forma-3d';
const { loadForma } = await import(source);
const engine = await loadForma();
const models = new URL('../assets/models/', import.meta.url);
const round = (value) => Math.round(value * 1e6) / 1e6;
const gamePosition = ([x, y, z]) => [-x, z, y];

function appendGlb(part, bytes) {
  const glb = Buffer.from(bytes);
  const jsonEnd = 20 + glb.readUInt32LE(12);
  const gltf = JSON.parse(glb.toString('utf8', 20, jsonEnd));
  const data = jsonEnd + 8;
  const accessor = (id) => {
    const { bufferView, byteOffset = 0, count } = gltf.accessors[id];
    return { offset: data + gltf.bufferViews[bufferView].byteOffset + byteOffset, count };
  };
  for (const primitive of gltf.meshes[0].primitives) {
    const start = part.positions.length / 3;
    const vertices = accessor(primitive.attributes.POSITION);
    const indices = accessor(primitive.indices);
    const color = gltf.materials[primitive.material].pbrMetallicRoughness.baseColorFactor.slice(0, 3);
    for (let index = 0; index < vertices.count; index++) {
      const offset = vertices.offset + index * 12;
      const point = gamePosition([glb.readFloatLE(offset), glb.readFloatLE(offset + 4), glb.readFloatLE(offset + 8)]);
      part.positions.push(...point.map((value, axis) => round(value - part.origin[axis])));
      part.colors.push(...color);
    }
    for (let index = 0; index < indices.count; index++) {
      part.indices.push(start + glb.readUInt32LE(indices.offset + index * 4));
    }
  }
}

function pack({ name, origin, positions, colors, indices }) {
  const attribute = (array) => ({ itemSize: 3, type: 'Float32Array', array });
  return { name, origin, data: {
    attributes: { position: attribute(positions), color: attribute(colors) },
    index: { type: 'Uint16Array', array: indices },
  } };
}

const ships = {};
for (const type of ['cutter', 'transport', 'gunboat', 'frigate', 'drone', 'interceptor', 'gunship', 'bomber']) {
  const session = engine.createSession();
  try {
    const code = await readFile(new URL(`${type}.forma`, models), 'utf8');
    const result = session.eval(code, { strict: true });
    if (!result.ok) throw new Error(result.text);
    const groups = new Map();
    for (const [part, info] of Object.entries(result.parts)) {
      if (!info.watertight || info.non_manifold_edges) throw new Error(`${type}/${part} is not watertight.`);
      const name = part.startsWith('turret_') ? 'turret' : part.startsWith('light_') ? 'lights' : 'hull';
      if (!groups.has(name)) {
        const mount = result.parts.turret_mount;
        const origin = name === 'turret'
          ? gamePosition(mount.bbox_min.map((value, axis) => round((value + mount.bbox_max[axis]) / 2)))
          : [0, 0, 0];
        groups.set(name, { name, origin, positions: [], colors: [], indices: [] });
      }
      appendGlb(groups.get(name), session.exportBytes('glb', { part }));
    }
    ships[type] = Array.from(groups.values(), pack);
    console.log(`${type}: ${Object.keys(result.parts).length} watertight Forma parts`);
  } finally {
    session.free();
  }
}
await writeFile(new URL('ships.json', models), JSON.stringify(ships));
