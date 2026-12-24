/**
 * O'zbekcha matn qaysi yozuvda yozilganini harflar soniga qarab aniqlaydi.
 * Harf bo'lmasa (yoki teng bo'lsa) — null: chaqiruvchi o'zining sukutini ishlatadi.
 */
export function detectUzScript(...texts: string[]): "cyrl" | "latn" | null {
  let cyrl = 0;
  let latn = 0;
  for (const text of texts) {
    for (const ch of text) {
      if (/\p{Script=Cyrillic}/u.test(ch)) cyrl++;
      else if (/[A-Za-z]/.test(ch)) latn++;
    }
  }
  if (cyrl === latn) return null;
  return cyrl > latn ? "cyrl" : "latn";
}
