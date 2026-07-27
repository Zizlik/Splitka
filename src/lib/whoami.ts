import type { Event, Member } from '../types';

/**
 * „Tohle jsem já“ – identita TOHOTO telefonu, uložená v localStorage.
 * Kamarád si po otevření pozvánky jednou ťukne na svoje jméno a příště už se
 * aplikace neptá. Žádná registrace, žádné heslo.
 */

const KEY = 'splitka_whoami_v1';

export interface WhoAmI {
  /** vazba na adresář, když ji vybraný člen má – umožní poznat se i v dalších akcích */
  personId?: string;
  /** jméno pro párování v akcích, kde člen nemá personId */
  name?: string;
  /** eventId -> memberId; prázdný string = „jen se dívám“ */
  byEvent: Record<string, string>;
}

export function loadWhoAmI(): WhoAmI {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? '');
    if (parsed && typeof parsed === 'object') {
      return { ...parsed, byEvent: parsed.byEvent ?? {} };
    }
  } catch {}
  return { byEvent: {} };
}

function save(w: WhoAmI) {
  try {
    localStorage.setItem(KEY, JSON.stringify(w));
  } catch {}
}

const norm = (s: string) => s.trim().toLocaleLowerCase('cs');

/**
 * Kdo jsem v téhle akci. Vrací memberId, '' pro „jen se dívám“,
 * nebo null = ještě nevíme (zobrazí se výběr).
 */
export function resolveMe(event: Event): string | '' | null {
  const w = loadWhoAmI();
  const remembered = w.byEvent[event.id];
  if (remembered !== undefined) {
    if (remembered === '' || event.members.some((m) => m.id === remembered)) return remembered;
  }
  // zkusit se poznat podle adresáře nebo jména z dřívější volby
  let match: Member | undefined;
  if (w.personId) match = event.members.find((m) => m.personId === w.personId);
  if (!match && w.name) match = event.members.find((m) => norm(m.name) === norm(w.name!));
  if (match) {
    rememberMe(event, match);
    return match.id;
  }
  return null;
}

export function rememberMe(event: Event, member: Member | null) {
  const w = loadWhoAmI();
  w.byEvent[event.id] = member?.id ?? '';
  if (member) {
    if (member.personId) w.personId = member.personId;
    w.name = member.name;
  }
  save(w);
}

/** Umožní „to nejsem já“ – smaže volbu pro akci a nechá výběr zobrazit znovu. */
export function forgetMe(eventId: string) {
  const w = loadWhoAmI();
  delete w.byEvent[eventId];
  save(w);
}
