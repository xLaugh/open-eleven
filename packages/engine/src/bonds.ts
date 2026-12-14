// Les personnages qui reviennent : le mentor du vestiaire et l'agent. Leur nom ne vient
// d'aucun tirage : il découle du nom du joueur, donc il est le même à chaque affichage, dans
// chaque événement de leur histoire, et au rejeu du serveur (aucun hasard consommé).

import type { CareerState } from "./types";
import { COACH_NAMES, NAME_POOLS } from "@open-eleven/content";

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Le vétéran du vestiaire qui prend le jeune sous son aile : un nom du pays du joueur. */
export function mentorName(s: CareerState): string {
  const pool = NAME_POOLS[s.nationality.id] || NAME_POOLS.fr;
  const h = hashStr(s.name + "|mentor");
  const first = pool.first[h % pool.first.length];
  const last = pool.last[(h >>> 8) % pool.last.length];
  return `${first.charAt(0)}. ${last}`;
}

/** L'agent : un professionnel du milieu, sans nationalité particulière. */
export function agentName(s: CareerState): string {
  return COACH_NAMES[hashStr(s.name + "|agent") % COACH_NAMES.length];
}
