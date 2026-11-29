/**
 * Clean Typography port: normalize CJK/Latin spacing and loose punctuation
 * without touching code, math or link destinations.
 */
export function cleanTypography(input: string): string {
  if (!input) return input;
  const tokens: string[] = [];
  const hold = (value: string) => `\u0000T${tokens.push(value) - 1}\u0000`;

  let text = input;
  // Protect fenced code blocks first, then inline code, math and link targets.
  text = text.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, hold);
  text = text.replace(/`[^`\n]*`/g, hold);
  text = text.replace(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g, hold);
  text = text.replace(/\]\([^)\n]*\)/g, hold);
  text = text.replace(/<[^>\n]+>/g, hold);

  // CJK punctuation should hug the words; remove existing loose spaces.
  text = text.replace(/([\p{Script=Han}])[ 	]+([，。！？；：、）】》」』”’])/gu, '$1$2');
  text = text.replace(/([（【《「『“‘])[ 	]+([\p{Script=Han}])/gu, '$1$2');
  text = text.replace(/([，。！？；：、])[ 	]+/gu, '$1');

  // One space between Han characters and Latin letters/digits, both directions.
  text = text.replace(/([\p{Script=Han}])([A-Za-z0-9])/gu, '$1 $2');
  text = text.replace(/([A-Za-z0-9])([\p{Script=Han}])/gu, '$1 $2');

  return text.replace(/\u0000T(\d+)\u0000/g, (_, index) => tokens[Number(index)] ?? '');
}