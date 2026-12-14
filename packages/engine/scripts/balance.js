// Contrôle d'ÉQUILIBRAGE : joue des centaines de carrières avec des stratégies de choix aveugles et
// compare les résultats à des fourchettes. Les carrières de référence (golden.json) protègent le
// déterminisme, pas l'équilibrage : un nouvel événement trop généreux, ou une règle qui rend l'élite
// inaccessible, passe tous les tests. Ce script le voit.
//
//   node packages/engine/scripts/balance.js            250 carrières par stratégie
//   node packages/engine/scripts/balance.js --n 600    plus de carrières, moins de bruit
//   node packages/engine/scripts/balance.js --json     sortie lisible par une machine
//
// Tout est déterministe (dates et choix fixes) : une même version du moteur donne toujours les mêmes
// chiffres. Une fourchette franchie signifie qu'un changement a déplacé l'équilibre. Si c'est voulu,
// on relit les chiffres, puis on déplace la fourchette dans BANDS, avec la même note de version.
//
// Les trois premiers choix du journal sont ceux de la création (hygiène de vie, entourage, centre de
// formation) : ils restent fixes, sinon on mesure la création du joueur et non ses décisions.
const { loadEngine } = require("../test/load-engine");

const args = process.argv.slice(2);
const N = args.includes("--n") ? Number(args[args.indexOf("--n") + 1]) : 250;
const AS_JSON = args.includes("--json");
const E = loadEngine();

function dateFor(i) {
  const y = 2026 + (i % 7), m = 1 + (i % 12), d = 1 + ((i * 7 + (i >> 3)) % 28);
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
const CREATION = [0, 0, 0];
const STRATEGIES = {
  "toujours la 1re option": () => [...CREATION, ...Array(400).fill(0)],
  "toujours la 2e option": () => [...CREATION, ...Array(400).fill(1)],
  "toujours la dernière option": () => [...CREATION, ...Array(400).fill(99)],
  "au hasard": (i) => {
    let x = i * 9301 + 49297;
    return [...CREATION, ...Array.from({ length: 400 }, () => { x = (x * 9301 + 49297) % 233280; return x % 3; })];
  },
};

// Fourchettes tolérées, en % de carrières (ou en unités pour la durée et le score). Elles encadrent les
// valeurs mesurées à la version 10.95 : elles servent à repérer une dérive, pas à fixer une cible.
const BANDS = {
  elite: [8, 40],          // % de carrières qui touchent l'élite
  ballon: [0, 7],          // % de carrières avec au moins un Ballon d'Or
  worldCup: [0, 4],        // % de carrières avec au moins une Coupe du monde gagnée
  seasons: [18, 33],       // durée moyenne (saisons)
  score: [125, 190],       // score moyen
  spread: 0.2,             // écart maximal entre la meilleure et la moins bonne stratégie, en part du score moyen
};

const results = {};
for (const [name, make] of Object.entries(STRATEGIES)) {
  let elite = 0, ballon = 0, worldCup = 0, seasons = 0, score = 0;
  for (let i = 0; i < N; i++) {
    const date = dateFor(i);
    const choices = make(i);
    const s = E.replayDaily(date, choices);
    score += E.scoreDaily(date, choices);
    seasons += s.seasons.length;
    if (s.seasons.some((x) => x.level === "elite")) elite++;
    if (s.trophies.ballon > 0) ballon++;
    if (s.trophies.worldCup > 0) worldCup++;
  }
  results[name] = {
    elite: (100 * elite) / N, ballon: (100 * ballon) / N, worldCup: (100 * worldCup) / N,
    seasons: seasons / N, score: score / N,
  };
}

const problems = [];
const check = (name, key, label, unit) => {
  const v = results[name][key], [lo, hi] = BANDS[key];
  if (v < lo || v > hi) problems.push(`${name} : ${label} ${v.toFixed(1)}${unit} hors de [${lo}, ${hi}]`);
};
for (const name of Object.keys(results)) {
  check(name, "elite", "élite", " %");
  check(name, "ballon", "Ballon d'Or", " %");
  check(name, "worldCup", "Coupe du monde", " %");
  check(name, "seasons", "durée", " saisons");
  check(name, "score", "score", "");
}
const scores = Object.values(results).map((r) => r.score);
const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
const spread = (Math.max(...scores) - Math.min(...scores)) / mean;
if (spread > BANDS.spread) problems.push(`écart entre stratégies ${(spread * 100).toFixed(0)} % du score moyen (max ${BANDS.spread * 100} %) : une façon de jouer domine`);

if (AS_JSON) {
  console.log(JSON.stringify({ version: E.ENGINE_VERSION, n: N, results, spread, problems }, null, 1));
} else {
  console.log(`Équilibrage · moteur ${E.ENGINE_VERSION} · ${N} carrières par stratégie\n`);
  for (const [name, r] of Object.entries(results)) {
    console.log(`${name.padEnd(30)} score ${r.score.toFixed(0).padStart(4)} · ${r.seasons.toFixed(1)} saisons · élite ${r.elite.toFixed(1)} % · Ballon d'Or ${r.ballon.toFixed(1)} % · Coupe du monde ${r.worldCup.toFixed(1)} %`);
  }
  console.log(`\nÉcart entre stratégies : ${(spread * 100).toFixed(0)} % du score moyen`);
  console.log(problems.length ? "\nDérive détectée :\n  - " + problems.join("\n  - ") : "\nToutes les mesures sont dans leurs fourchettes.");
}
process.exit(problems.length ? 1 : 0);
