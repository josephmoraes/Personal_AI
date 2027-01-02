export const newsTopics = [
  { id: "economia", label: "Economia" }, { id: "mundo", label: "Mundo" },
  { id: "saude", label: "Saúde" }, { id: "educacao", label: "Educação" },
  { id: "esportes", label: "Esportes" }, { id: "cultura", label: "Cultura" },
  { id: "ciencia", label: "Ciência e tecnologia" }, { id: "politica", label: "Política" },
  { id: "ambiente", label: "Meio ambiente" },
] as const;
export type NewsTopic = typeof newsTopics[number]["id"];
export type NewsArticle = { title: string; url: string; source: string; topic: NewsTopic | "geral"; publishedAt: string | null };
export function normalizeTopics(input: unknown): NewsTopic[] {
  if (!Array.isArray(input)) return [];
  return newsTopics.filter(topic => input.includes(topic.id)).map(topic => topic.id);
}
/** Rotate public discovery topics daily while preference learning is enabled. */
export function discoveryTopics(day: string, selected: NewsTopic[]): NewsTopic[] {
  const available = newsTopics.map(t => t.id).filter(id => !selected.includes(id));
  if (!available.length) return [];
  const index = Math.floor(Date.parse(day + "T12:00:00Z") / 86400000);
  if (!Number.isFinite(index)) return [];
  return Array.from({ length: Math.min(3, available.length) }, (_, i) => available[((index + i) % available.length + available.length) % available.length]);
}
export function decodeFeedText(value: string) {
  const entities: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (match, entity: string) => {
    if (entity[0] !== "#") return entities[entity.toLowerCase()] || match;
    const code = entity[1].toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return Number.isInteger(code) && code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "";
  }).trim();
}
export function safeArticleUrl(value: string): string | null {
  try {
    const url = new URL(decodeFeedText(value));
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !["agenciabrasil.ebc.com.br", "www.bbc.com", "bbc.com", "www.bbc.co.uk", "bbc.co.uk"].includes(url.hostname)) return null;
    url.search = ""; url.hash = "";
    return url.toString();
  } catch { return null; }
}
export function arrangeNews(groups: NewsArticle[][], topics: NewsTopic[], limit = 24): NewsArticle[] {
  const seen = new Set<string>(), result: NewsArticle[] = [];
  const ordered = [...groups].sort((a, b) => Number(topics.includes(b[0]?.topic as NewsTopic)) - Number(topics.includes(a[0]?.topic as NewsTopic)));
  for (let i = 0; i < 30 && result.length < limit; i++) {
    for (const group of ordered) {
      const item = group[i];
      if (!item || seen.has(item.url)) continue;
      seen.add(item.url); result.push(item);
      if (result.length >= limit) break;
    }
  }
  return result;
}
