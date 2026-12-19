// Stage de pré-saison à l'étranger (v10.98).
//
// En intersaison, le joueur peut partir préparer sa saison dans un pays
// étranger : la langue du pays progresse fortement (addLang), un style de jeu
// est travaillé (t/p/m/c selon le pays), mais la forme et un peu d'argent
// y passent. Le choix est journalisé (0 = rester au club, 1..3 = stage) et
// rejoué à l'identique par le serveur (challenge.ts replayRun, même point,
// même ordre de rng).

import { rng } from "./rng";
import { weightedRandom, clamp } from "./utils";
import { addLang, langOf, foreignLangFor } from "./languages";
import { countryOf } from "./clubs";
import { tx, renderText } from "./text";
import type { CareerState } from "./types";
import { BALANCE, COUNTRIES } from "@open-eleven/content";

export interface CampOffer {
  countryId: string;
  /** Stat travaillée pendant le stage : t / p / m / c. */
  style: "t" | "p" | "m" | "c";
}

// Proposé à l'arrivée dans un pays dont on ne parle pas la langue, sinon au hasard.
export function campDueThisSeason(s: CareerState): boolean {
  if (foreignLangFor(s)) return true;
  return rng() < BALANCE.preSeasonCampChance;
}

function hashId(id: string): number { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return h; }
const STYLES: CampOffer["style"][] = ["t", "p", "m", "c"];

// Trois destinations, hors du pays du club, style dérivé du pays (déterministe).
export function campOffersFor(s: CareerState): CampOffer[] {
  const pool = COUNTRIES.filter((c) => c.id !== s.club.countryId);
  if (!pool.length) return [];
  const picks: CampOffer[] = [];
  const used = new Set<string>();
  while (picks.length < 3 && used.size < pool.length) {
    const c = weightedRandom(pool, (x) => 1 + (hashId(x.id + s.year) % 3));
    if (used.has(c.id)) continue;
    used.add(c.id);
    picks.push({ countryId: c.id, style: STYLES[hashId(c.id) % 4] });
  }
  return picks;
}

export function applyCamp(s: CareerState, offer: CampOffer) {
  const country = countryOf(offer.countryId);
  const langId = langOf(offer.countryId);
  // Immersion : la langue du pays de stage progresse fortement.
  addLang(s, langId, 30);
  // Style de jeu travaillé selon le pays.
  s.stats[offer.style] = clamp(s.stats[offer.style] + 3, 0, 100);
  // Le voyage et le décalage coûtent de la forme et un peu d'argent.
  s.form = clamp(s.form - 4, 0, 100);
  s.money = Math.max(0, s.money - 0.15);
  const line = tx(s, "campDone", { country: country ? country.name : offer.countryId, lang: langId });
  s.history.push({ age: s.age, text: renderText(s, line), impact: 3 });
}
