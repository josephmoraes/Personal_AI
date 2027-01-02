import { XMLParser } from "fast-xml-parser";
import { arrangeNews, decodeFeedText, safeArticleUrl, type NewsArticle, type NewsTopic } from "./news-core";

type Feed = { url: string; source: string; topic: NewsTopic | "geral" };
const agency = "https://agenciabrasil.ebc.com.br";
const feeds: Feed[] = [
  { url: agency + "/rss/ultimasnoticias/feed.xml", source: "Agência Brasil", topic: "geral" },
  { url: "https://feeds.bbci.co.uk/portuguese/rss.xml", source: "BBC News Brasil", topic: "geral" },
  ...(["economia", "saude", "educacao", "esportes", "politica"] as const).map(topic => ({
    url: agency + "/rss/" + topic + "/feed.xml", source: "Agência Brasil", topic,
  })),
  { url: agency + "/rss/internacional/feed.xml", source: "Agência Brasil", topic: "mundo" },
  ...([["cultura", "cultura"], ["ciencia", "pesquisa-e-inovacao"], ["ambiente", "meio-ambiente"]] as const).map(([topic, slug]) => ({
    url: agency + "/radioagencia-nacional/rss/" + slug + "/feed.xml", source: "Radioagência Nacional", topic,
  })),
];
const parser = new XMLParser({ processEntities: false, parseTagValue: false, ignoreAttributes: true, trimValues: true });
const cache = new Map<string, { expires: number; articles: NewsArticle[] }>();
const inflight = new Map<string, Promise<NewsArticle[]>>();

async function limitedText(response: Response) {
  if (!response.body) throw new Error("Feed vazio");
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let text = "", size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1_500_000) throw new Error("Feed excedeu o limite");
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally { await reader.cancel().catch(() => undefined); }
}
async function fetchFeed(feed: Feed): Promise<NewsArticle[]> {
  const saved = cache.get(feed.url);
  if (saved && saved.expires > Date.now()) return saved.articles;
  const pending = inflight.get(feed.url);
  if (pending) return pending;
  const request = (async () => {
    const response = await fetch(feed.url, { signal: AbortSignal.timeout(8000), redirect: "manual" });
    if (!response.ok) throw new Error("Fonte indisponível");
    const xml = await limitedText(response);
    const data = parser.parse(xml) as { rss?: { channel?: { item?: unknown } } };
    const raw = data.rss?.channel?.item;
    const items = (Array.isArray(raw) ? raw : raw ? [raw] : []) as Array<Record<string, unknown>>;
    const articles: NewsArticle[] = [];
    for (const item of items.slice(0, 20)) {
      if (typeof item.title !== "string" || typeof item.link !== "string") continue;
      const title = decodeFeedText(item.title).replace(/\s+/g, " ").slice(0, 300);
      const url = safeArticleUrl(item.link);
      const timestamp = typeof item.pubDate === "string" ? Date.parse(item.pubDate) : NaN;
      if (title && url) articles.push({ title, url, source: feed.source, topic: feed.topic,
        publishedAt: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null });
    }
    if (!articles.length) throw new Error("Feed sem notícias válidas");
    cache.set(feed.url, { expires: Date.now() + 15 * 60_000, articles });
    return articles;
  })();
  inflight.set(feed.url, request);
  try { return await request; } finally { inflight.delete(feed.url); }
}
export async function getNews(topics: NewsTopic[], discovery: NewsTopic[] = []) {
  const selected = feeds.filter(feed => feed.topic === "geral" || topics.includes(feed.topic) || discovery.includes(feed.topic));
  const results = await Promise.allSettled(selected.map(fetchFeed));
  results.forEach((result, index) => {
    if (result.status === "rejected") console.warn("Falha no feed", selected[index].source, result.reason instanceof Error ? result.reason.message : "erro desconhecido");
  });
  const groups = results.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
  return { articles: arrangeNews(groups, topics), unavailable: selected.filter((_, i) => results[i].status === "rejected").map(f => f.source),
    checkedAt: new Date().toISOString() };
}
