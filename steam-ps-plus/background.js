const api = globalThis.browser ?? globalThis.chrome;

const ORIGIN = { origins: ["https://www.playstation.com/*"] };
const CACHE_MS = 12 * 60 * 60 * 1000;
// Ubisoft+ Classics oyunları zaten plus-games-list içinde. "Oyun denemeleri" (plus-trials-list)
// bilerek alınmıyor: süreli deneme, oyunun aboneliğe dahil olması demek değil.
const LISTS = [
  ["extra", "plus-games-list"],
  ["top", "plus-classics-list"],
];

const pending = new Map();
const indexes = new Map(); // ülke -> { fetchedAt, index }

function indexFor(country, catalog) {
  const known = indexes.get(country);
  if (known?.fetchedAt === catalog.fetchedAt) return known.index;
  const index = PSPlusMatch.createIndex(catalog.items);
  indexes.set(country, { fetchedAt: catalog.fetchedAt, index });
  return index;
}

async function fetchList(locale, tier, list) {
  const url = `https://www.playstation.com/bin/imagic/gameslist?locale=${locale}&categoryList=${list}`;
  const response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const games = (await response.json()).flatMap((group) => group.games);
  // Boş liste "hiçbir oyun yok" değil, kaynağın bozulduğu anlamına gelir.
  if (!games.length) throw new Error("empty list");
  return games.map((g) => ({
    id: g.conceptId,
    names: [...new Set([g.name, g.nameEn].filter(Boolean))],
    devices: g.device ?? [],
    tier,
  }));
}

async function download(country) {
  const { locale } = PSPlusCountries.byCode[country];
  const lists = await Promise.all(LISTS.map(([tier, list]) => fetchList(locale, tier, list)));
  const catalog = { fetchedAt: Date.now(), items: lists.flat() };
  await api.storage.local.set({ [`catalog:${country}`]: catalog });
  return catalog;
}

async function getCatalog(country, force) {
  const key = `catalog:${country}`;
  const cached = (await api.storage.local.get(key))[key];
  if (cached && !force && Date.now() - cached.fetchedAt < CACHE_MS) return cached;

  if (!pending.has(country)) {
    pending.set(country, download(country).finally(() => pending.delete(country)));
  }
  try {
    return await pending.get(country);
  } catch (error) {
    if (!force && cached) return { ...cached, stale: true };
    throw error;
  }
}

async function handle(message) {
  if (!PSPlusCountries.byCode[message.country]) return { error: "country" };
  try {
    const catalog = await getCatalog(message.country, message.type === "refresh");
    const info = { fetchedAt: catalog.fetchedAt, stale: Boolean(catalog.stale), count: catalog.items.length };
    if (message.type === "refresh") return info;
    const index = indexFor(message.country, catalog);
    const find = ({ name, appId }) => PSPlusMatch.find(index, name, appId, PSPlusOverrides);
    if (message.type === "lookupMany") {
      return { tiers: Object.fromEntries(message.games.map((game) => [game.appId, find(game)?.item.tier ?? null])) };
    }
    return { ...info, match: find(message) };
  } catch (error) {
    console.error("PS Plus kataloğu alınamadı:", error);
    const allowed = await api.permissions.contains(ORIGIN);
    return { error: allowed ? "network" : "permission" };
  }
}

api.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!["lookup", "lookupMany", "refresh"].includes(message?.type)) return;
  handle(message).then(sendResponse);
  return true;
});
