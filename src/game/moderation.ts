/**
 * Moderação de texto digitado pelo jogador (hoje: o nick). Módulo puro, usado pela interface
 * (aviso imediato) e pelo servidor (decisão que vale).
 *
 * Para evitar falsos positivos há duas listas: `ANYWHERE`, só com termos que não aparecem
 * dentro de palavras comuns, e `WHOLE`, comparada apenas com palavras inteiras (assim
 * “computador”, “enviado”, “Vasco” ou “sexta” passam).
 */

/** termos inequívocos: bloqueados mesmo grudados em outras palavras */
const ANYWHERE = [
  // palavrões e sexual explícito
  'caralho', 'buceta', 'boceta', 'xoxota', 'piroca', 'punheta', 'boquete', 'arrombado', 'fodase', 'foder', 'fodido', 'merda', 'vagabunda',
  'filhodaputa', 'fdputa', 'putaria', 'pornhub', 'xvideos', 'porno', 'pornografia', 'fuck', 'blowjob', 'dildo',
  // drogas ilícitas
  'cocaina', 'maconha', 'metanfetamina', 'cannabis', 'marijuana', 'traficante',
  // discriminação, ódio e violações de direitos
  'nazista', 'nazismo', 'hitler', 'nigger', 'nigga', 'mongoloide', 'retardado', 'viadinho', 'traveco', 'boiola', 'sapatao',
  'suastica', 'whitepower', 'pedofil', 'pedophil', 'estupr', 'rapist',
];

/** só como palavra inteira (ou o nick inteiro, com ou sem separadores) */
const WHOLE = [
  'porra', 'puta', 'puto', 'putas', 'putos', 'viado', 'viados', 'bicha', 'cu', 'cuzao', 'cuzona', 'pau', 'rola', 'pinto', 'penis', 'vagina', 'anus',
  'cacete', 'corno', 'vadia', 'bosta', 'babaca', 'otario', 'fdp', 'pqp', 'vsf', 'tnc', 'vtnc', 'krl', 'sexo', 'sex', 'porn', 'xxx', 'rape', 'shit', 'bitch', 'cunt', 'dick', 'pussy', 'asshole',
  'nazi', 'kkk88', 'crioulo', 'fag', 'faggot',
  'crack', 'lsd', 'mdma', 'ecstasy', 'heroin', 'semata', 'temato',
];

/** ameaças, assédio e incitação: comparadas com o texto inteiro sem separadores, em qualquer posição */
const PHRASES = [
  'voutematar', 'voumatar', 'vaisematar', 'sematar', 'vaimorrer', 'matetodos', 'matargays', 'matarnegros', 'mategays', 'matenegros',
  'killyourself', 'killall', 'vaisefoder', 'tomarnocu', 'chupameu', 'mamameu',
];

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g', '@': 'a', $: 's' };

/** "porra" → /p+o+r+r+a+/: letras esticadas são pegas sem encurtar letras duplas legítimas. */
const stretch = (word: string) => [...word].map((c) => `${c}+`).join('');
const ANYWHERE_RE = new RegExp(ANYWHERE.map(stretch).join('|'));
const WHOLE_RE = new RegExp(`^(?:${WHOLE.map(stretch).join('|')})$`);
const PHRASE_RE = new RegExp(`^(?:eu)?(?:${PHRASES.map(stretch).join('|')})`);

function words(text: string): string[] {
  const out: string[] = [];
  let letters = '';
  for (const w of text.split(/[^a-z0-9]+/)) {
    // "p u t a": letras soltas em sequência formam uma palavra
    if (w.length === 1) {
      letters += w;
      continue;
    }
    if (letters) out.push(letters);
    letters = '';
    if (w) out.push(w);
  }
  if (letters) out.push(letters);
  return out;
}

export function isOffensive(raw: string): boolean {
  const base = raw
    .normalize('NFKC')
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2') // SuperPuta → Super Puta
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
  // duas leituras dos números: como letras disfarçadas e como enfeite (“puta123”)
  const variants = [base.replace(/[013457 89@$]/g, (c) => LEET[c] ?? c), base.replace(/[0-9]/g, ' ')];
  return variants.some((v) => {
    const squashed = v.replace(/[^a-z0-9]/g, '');
    return ANYWHERE_RE.test(squashed) || WHOLE_RE.test(squashed) || PHRASE_RE.test(squashed) || words(v).some((w) => WHOLE_RE.test(w));
  });
}

export const OFFENSIVE_NICK_MESSAGE =
  'Este nick não é permitido: não use palavrões, termos sexuais, drogas, discriminação, ofensas, ameaças ou incitação a crimes. Escolha outro.';
