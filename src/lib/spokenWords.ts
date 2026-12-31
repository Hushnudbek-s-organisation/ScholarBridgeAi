const segments = new Map<string, Intl.Segmenter>();

// Spaces alone treat entire Chinese and Japanese answers as a single word.
export function spokenWords(text: string) {
  const locale = /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text) ? "ja" :
    /\p{Script=Han}/u.test(text) ? "zh" : "";
  if (locale && typeof Intl.Segmenter === "function") {
    let segmenter = segments.get(locale);
    if (!segmenter) {
      segmenter = new Intl.Segmenter(locale, { granularity: "word" });
      segments.set(locale, segmenter);
    }
    return Array.from(segmenter.segment(text)).filter(item => item.isWordLike).map(item => item.segment);
  }
  return text.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}’'‘-]*/gu) ?? [];
}
