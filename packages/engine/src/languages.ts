// Les langues d'une carrière : celle qu'on parle en grandissant, celles qu'on apprend en
// jouant à l'étranger. Aucun hasard ici : tout découle de l'état (stats, âge, club), donc
// le rejeu d'une carrière par le serveur retombe sur les mêmes valeurs.
//
//   s.langs = { fr: 100, es: 45 }   niveau de 0 à 100 par langue
//
// Sous FLUENT, la langue du pays où l'on joue pèse sur la saison (vestiaire, coach, moral,
// note) ; au-dessus, un joueur expatrié se sent chez lui et joue un peu mieux. Chaque saison
// passée dans un pays fait progresser sa langue, plus vite quand on est jeune, mental et
// sociable. Les événements de langue (fx.lang) accélèrent ou freinent l'apprentissage.

import { clamp } from "./utils";
import { countryOf, clubHomeOf } from "./clubs";
import { dualNatOf } from "./nationality";
import { hasTrait } from "./player";
import { tx } from "./text";
import type { CareerState, SeasonReport } from "./types";
import { COUNTRY_LANG, LANGUAGES } from "@open-eleven/content";

/** Niveau à partir duquel on « parle » une langue : plus de barrière, plus de pénalité. */
export const FLUENT = 70;
/** Une langue délaissée perd RUST_PER_SEASON points par saison, sans descendre sous RUST_FLOOR. */
const RUST_PER_SEASON = 4;
const RUST_FLOOR = 40;

/** Langue principale d'un pays ; un pays inconnu parle « sa propre langue ». */
export function langOf(countryId: string): string {
  return COUNTRY_LANG[countryId] || countryId;
}

export function langName(langId: string): string {
  return LANGUAGES[langId] ? LANGUAGES[langId].name : langId;
}

/** Langue maternelle du joueur : celle de son pays d'origine à la création (elle ne change pas avec une bascule de sélection). */
export function nativeLangOf(s: CareerState): string {
  if (!s.nativeLang) s.nativeLang = langOf(s.nationality.homeCountryId);
  return s.nativeLang;
}

/**
 * Les langues du joueur. Créées à la demande : une carrière sauvegardée avant l'arrivée des
 * langues les découvre ici, avec la langue maternelle pour seul acquis.
 */
export function langsOf(s: CareerState): { [lang: string]: number } {
  if (!s.langs) s.langs = { [nativeLangOf(s)]: 100 };
  return s.langs;
}

/** Niveau (0-100) dans la langue du pays donné. */
export function langLevelIn(s: CareerState, countryId: string): number {
  return langsOf(s)[langOf(countryId)] || 0;
}

/** Les langues parlées couramment, de la mieux maîtrisée à la moins bien. */
export function spokenLangs(s: CareerState): string[] {
  const langs = langsOf(s);
  return Object.keys(langs).filter((l) => langs[l] >= FLUENT).sort((a, b) => langs[b] - langs[a]);
}

/** Vrai si la langue du pays du club n'est pas encore maîtrisée (le dépaysement joue). */
export function foreignLangFor(s: CareerState): boolean {
  return langLevelIn(s, s.club.countryId) < FLUENT;
}

/** Ajoute des points dans la langue du pays du club (événements, immersion). */
export function addLang(s: CareerState, langId: string, points: number): number {
  const langs = langsOf(s);
  const before = langs[langId] || 0;
  langs[langId] = clamp(before + points, 0, 100);
  return langs[langId] - before;
}

/** Le joueur arrive avec ses langues : la maternelle, celle du club de départ s'il est à l'étranger, celle de sa seconde sélection. */
export function initLangs(s: CareerState) {
  const native = nativeLangOf(s);
  s.langs = { [native]: 100 };
  const clubLang = langOf(s.club.countryId);
  if (clubLang !== native && s.club.countryId !== clubHomeOf(s.nationality)) s.langs[clubLang] = 30;
  const dual = dualNatOf(s);
  if (dual) {
    const dualLang = langOf(dual.homeCountryId);
    if (!s.langs[dualLang]) s.langs[dualLang] = 55; // parlée à la maison, sans être maîtrisée
  }
}

/** Ce que le joueur voit d'un pays pour sa langue : { id, name, level, fluent, abroad }. */
export function langStatus(s: CareerState, countryId: string) {
  const id = langOf(countryId);
  const level = langsOf(s)[id] || 0;
  return { id, name: langName(id), level, fluent: level >= FLUENT, abroad: countryId !== clubHomeOf(s.nationality) };
}

/**
 * Début de saison : la langue du pays où l'on joue pèse (ou aide) sur la saison, puis on y
 * progresse. L'effet se lit sur le niveau d'AVANT la progression : la première saison dans un
 * pays est la plus dure. Écrit `report.langRating`, que la note de saison ajoute.
 */
export function languageSeason(s: CareerState, report: SeasonReport) {
  const country = countryOf(s.club.countryId);
  if (!country) return;
  const id = langOf(country.id);
  const langs = langsOf(s);
  const level = langs[id] || 0;

  if (level < FLUENT) {
    const gap = (FLUENT - level) / FLUENT; // 1 = aucun mot, 0 = à la limite
    s.teamRel = clamp(s.teamRel - Math.round(4 * gap), 5, 100);
    s.coachRel = clamp(s.coachRel - Math.round(2 * gap), 5, 100);
    s.moral = clamp(s.moral - Math.round(3 * gap), 5, 100);
    report.langRating = -0.35 * gap;
  } else if (country.id !== clubHomeOf(s.nationality)) {
    s.teamRel = clamp(s.teamRel + 2, 5, 100);
    s.moral = clamp(s.moral + 1, 5, 100);
    report.langRating = 0.1;
    if (!s.seasonsAtClub) report.lines.push({ text: tx(s, "langAtEase", { lang: langName(id) }), impact: 2 });
  }

  // Une langue qu'on ne pratique plus se rouille (jamais sous 40 : on la retrouve vite).
  const native = nativeLangOf(s);
  for (const other of Object.keys(langs)) {
    if (other !== id && other !== native && langs[other] > RUST_FLOOR) langs[other] = Math.max(RUST_FLOOR, langs[other] - RUST_PER_SEASON);
  }

  if (level < 100 && country.id !== clubHomeOf(s.nationality)) {
    let gain = 26 + (s.stats.m - 50) / 4 + (s.stats.c - 50) / 8;
    if (s.age <= 19) gain += 10;
    else if (s.age >= 31) gain -= 8;
    if (hasTrait(s, "polyglot")) gain *= 1.3;
    gain = clamp(Math.round(gain), 10, 45);
    const now = clamp(level + gain, 0, 100);
    langs[id] = now;
    if (level < FLUENT && now >= FLUENT) {
      report.lines.push({ text: tx(s, "langFluent", { lang: langName(id) }), impact: 4 });
      s.history.push({ age: s.age, text: tx(s, "langFluentHist", { lang: langName(id) }), impact: 4 });
      // Quatre langues parlées en même temps : le don des langues devient un trait, qui accélère les suivantes.
      if (spokenLangs(s).length >= 4 && !hasTrait(s, "polyglot")) {
        s.traits.push("polyglot");
        s.history.push({ age: s.age, text: tx(s, "langPolyglot"), impact: 5 });
      }
    } else if (now < FLUENT) {
      report.lines.push({ text: tx(s, "langLearning", { lang: langName(id), level: now }), impact: -Math.round(1 + 3 * ((FLUENT - level) / FLUENT)) });
    }
  }
}
