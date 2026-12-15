// Run independently to refresh measurements without downloading model packs.
// Optional arguments supply local copies of the two source files, in order.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const dexUrl = 'https://zukan.pokemon.co.jp/zukan-api/api/search/?limit=2000';
const namesUrl = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon_species.csv';
const data = name => new URL('../../public/data/' + name + '.json', import.meta.url);
const load = async name => JSON.parse(await readFile(data(name), 'utf8'));

async function source(path, url) {
  if (path) return readFile(path, 'utf8');
  const response = await fetch(url, { signal: AbortSignal.timeout(45000) });
  if (!response.ok) throw new Error(url + ' HTTP ' + response.status);
  return response.text();
}

// Form numbers from the Japanese Pokédex, independent of the model pack's aliases.
// Castform weather variants and armored Mewtwo share the corresponding base entry.
const forms = {
  mega: 1, 'mega-x': 1, 'mega-y': 2, alola: 1, hisui: 1, galar: 1, paldea: 1,
  'greninja-mega': 2, 'meowth-galar': 2, 'white-striped': 2, origin: 1,
  'paldea-aqua': 3, 'paldea-blaze': 2, 'paldea-combat': 1, 'rapid-strike': 1,
  primal: 1, therian: 1, ash: 1, dusk: 2, midnight: 1, 'dawn-wings': 2,
  'dusk-mane': 1, ultra: 3, cornerstone: 3, hearthflame: 2, wellspring: 1,
  fan: 4, frost: 3, heat: 1, mow: 5, wash: 2, sky: 1, bloodmoon: 1, school: 1,
  rainy: 0, snowy: 0, sunny: 0, armored: 0
};

export async function loadDexHeights(dexPath, namesPath) {
  const [dex, csv, glb, sprites] = await Promise.all([
    source(dexPath, dexUrl), source(namesPath, namesUrl), load('pokemon-3d-models'), load('sprites')
  ]);
  const heights = new Map(JSON.parse(dex).results.map(r => [Number(r.no) + '/' + r.sub, Number(r.takasa)]));
  const species = new Map(csv.trim().split(/\r?\n/).slice(1).map(line => {
    const [number, name] = line.split(',');
    return [name, Number(number)];
  }));
  const slugs = new Set([...Object.keys(glb), ...sprites.slugs, ...Object.values(sprites.byNameEn)]);
  return function withMeasurements(manifest) {
    const output = {};
    for (const slug of [...new Set([...slugs, ...Object.keys(manifest)])].sort()) {
      let name = slug;
      while (!species.has(name) && name.includes('-')) name = name.slice(0, name.lastIndexOf('-'));
      const suffix = slug.slice(name.length + 1);
      const sub = suffix ? (forms[slug] ?? forms[suffix]) : 0;
      // This battle-only form has no independent zukan entry.
      // https://pokeapi.co/api/v2/pokemon/eternatus-eternamax (1000 dm)
      const meters = slug === 'eternatus-eternamax' ? 100 : heights.get(species.get(name) + '/' + sub);
      if (!(meters > 0 && Number.isFinite(meters))) throw new Error('Missing Pokédex form for ' + slug);
      // Flag 0 has height data only. Never try to load a non-existent voxel asset.
      output[slug] = [manifest[slug]?.[0] || 0, meters];
    }
    return output;
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const measure = await loadDexHeights(process.argv[2], process.argv[3]);
  const previous = await load('cobblemon-models');
  const next = measure(previous);
  for (const [slug, [, height]] of Object.entries(next)) {
    if (height !== previous[slug]?.[1]) console.log(slug, previous[slug]?.[1], '->', height);
  }
  await writeFile(data('cobblemon-models'), JSON.stringify(next));
  console.log(Object.keys(next).length, 'heights');
}
