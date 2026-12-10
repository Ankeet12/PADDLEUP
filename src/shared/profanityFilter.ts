export interface TextSegment {
  text: string;
  isProfane: boolean;
}

const EXACT_SWEAR_WORDS = new Set([
  'ass',
  'asses',
  'asshat',
  'asshole',
  'assholes',
  'bastard',
  'bastards',
  'behenchod',
  'bhenchod',
  'bhosda',
  'bhosdi',
  'bhosdike',
  'bitch',
  'bitches',
  'bitching',
  'bitchy',
  'blowjob',
  'blowjobs',
  'bollocks',
  'bullshit',
  'bullshits',
  'chinal',
  'chod',
  'chodu',
  'chut',
  'chutiya',
  'chutiye',
  'chutiyapa',
  'cock',
  'cocks',
  'cocksucker',
  'cocksuckers',
  'cuck',
  'cucks',
  'cum',
  'cunt',
  'cunts',
  'dick',
  'dickhead',
  'dickheads',
  'dicks',
  'dipshit',
  'dipshits',
  'douche',
  'douchebag',
  'douchebags',
  'dumbass',
  'dumbasses',
  'fag',
  'faggot',
  'faggots',
  'fags',
  'fuck',
  'fucked',
  'fucker',
  'fuckers',
  'fucking',
  'fucks',
  'fuckoff',
  'fuckwit',
  'gaand',
  'gaandu',
  'gand',
  'gandu',
  'goddamn',
  'handjob',
  'harami',
  'haramkhor',
  'haramzada',
  'horseshit',
  'jackass',
  'jackasses',
  'jackoff',
  'jerkoff',
  'jhaatu',
  'jhatu',
  'kamina',
  'kamine',
  'kuttiya',
  'lauda',
  'laude',
  'lavda',
  'lawda',
  'loda',
  'lode',
  'lund',
  'madarchod',
  'motherfucker',
  'motherfuckers',
  'motherfucking',
  'nigga',
  'niggas',
  'nigger',
  'niggers',
  'prick',
  'pricks',
  'pussy',
  'pussies',
  'randi',
  'randwa',
  'retard',
  'retarded',
  'scumbag',
  'scumbags',
  'shit',
  'shithead',
  'shitheads',
  'shits',
  'shitty',
  'slut',
  'sluts',
  'tatti',
  'twat',
  'twats',
  'wanker',
  'wankers',
  'whore',
  'whores',
]);

const PREFIX_STEMS = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'motherfuck',
  'madarchod',
  'bhenchod',
  'behenchod',
  'bhosdik',
  'chutiy',
  'cocksuck',
  'bullshit',
  'dumbass',
  'jackass',
  'dipshit',
  'dickhead',
];

function mapLeetChar(ch: string): string {
  switch (ch) {
    case '@':
    case '4':
      return 'a';
    case '3':
      return 'e';
    case '1':
    case '!':
      return 'i';
    case '0':
      return 'o';
    case '$':
    case '5':
      return 's';
    case '7':
      return 't';
    default:
      return ch;
  }
}

function normalizeCandidate(raw: string, collapseAllRepeats: boolean): string {
  const lower = raw.toLowerCase();
  let stripped = '';
  for (let i = 0; i < lower.length; i++) {
    const ch = lower[i];
    // Strip separator/censor symbols inside obfuscated tokens like f*ck, sh_t, b!tch
    if (ch === '*' || ch === '_' || ch === '-' || ch === '.') continue;
    stripped += mapLeetChar(ch);
  }
  const lettersOnly = stripped.replace(/[^a-z]/g, '');
  if (!lettersOnly) return '';
  return collapseAllRepeats
    ? lettersOnly.replace(/(.)\1+/g, '$1')
    : lettersOnly.replace(/(.)\1{2,}/g, '$1$1');
}

function isNormalizedSwear(norm: string): boolean {
  if (!norm) return false;
  if (EXACT_SWEAR_WORDS.has(norm)) return true;
  for (const stem of PREFIX_STEMS) {
    if (norm.startsWith(stem)) return true;
  }
  return false;
}

/**
 * Checks whether a standalone token (possibly obfuscated with *, numbers, or repeated letters)
 * represents a swear word while avoiding false positives on harmless words like "pass", "classic", or "hello".
 */
export function isSwearToken(token: string): boolean {
  if (!token) return false;
  // Require at least 2 ASCII letters or swear-mask symbols
  if (!/[a-zA-Z*!@$0-9]/.test(token)) return false;

  const trimmed = token.replace(/^[^a-zA-Z0-9*@!$]+|[^a-zA-Z0-9*@!$]+$/g, '');
  if (trimmed.length < 3) return false;

  // Check plain lowercase letters first
  const plainLower = trimmed.toLowerCase().replace(/[^a-z]/g, '');
  if (plainLower.length >= 3 && isNormalizedSwear(plainLower)) {
    return true;
  }

  // Check with masked symbols (*) or leet substitutions (sh!t, f*ck, b1tch)
  const hasObfuscation = /[*_@!$\d]/.test(trimmed) || /(.)\1{2,}/i.test(trimmed);
  if (!hasObfuscation) {
    return false;
  }

  // Common pattern like f*ck, sh*t, b*tch, c*nt, f**k
  const starReplaced = trimmed.toLowerCase().replace(/[*]+/g, '*');
  if (/^f\*+c?k(ing|ed|er|s)?$/.test(starReplaced)) return true;
  if (/^s+h\*+t(ty|s)?$/.test(starReplaced)) return true;
  if (/^b\*+t?ch(es|ing)?$/.test(starReplaced)) return true;
  if (/^c\*+nt(s)?$/.test(starReplaced)) return true;
  if (/^d\*+ck(head|s)?$/.test(starReplaced)) return true;
  if (/^a\*+s(hole|holes)?$/.test(starReplaced)) return true;
  if (/^b\*+stard(s)?$/.test(starReplaced)) return true;

  const softNorm = normalizeCandidate(trimmed, false);
  const hardNorm = normalizeCandidate(trimmed, true);
  return isNormalizedSwear(softNorm) || isNormalizedSwear(hardNorm);
}

/**
 * Splits a message into ordered segments preserving exact text & whitespace,
 * flagging tokens that should be blurred by the chat profanity filter.
 */
export function splitProfanitySegments(text: string): TextSegment[] {
  if (!text) return [];
  const rawParts = text.split(/(\s+)/);
  const segments: TextSegment[] = [];

  for (const part of rawParts) {
    if (!part) continue;
    if (/^\s+$/.test(part)) {
      appendSegment(segments, part, false);
      continue;
    }

    // Separate leading/trailing punctuation so quotes/commas aren't blurred with the word
    const match = part.match(/^([^a-zA-Z0-9*@!$]*)(.+?)([^a-zA-Z0-9*@!$]*)$/);
    if (!match) {
      appendSegment(segments, part, false);
      continue;
    }

    const [, lead, core, trail] = match;
    if (lead) appendSegment(segments, lead, false);
    appendSegment(segments, core, isSwearToken(core));
    if (trail) appendSegment(segments, trail, false);
  }

  return segments;
}

function appendSegment(target: TextSegment[], text: string, isProfane: boolean): void {
  if (!text) return;
  const last = target[target.length - 1];
  if (last && !last.isProfane && !isProfane) {
    last.text += text;
    return;
  }
  target.push({ text, isProfane });
}

export function containsProfanity(text: string): boolean {
  return splitProfanitySegments(text).some((s) => s.isProfane);
}
