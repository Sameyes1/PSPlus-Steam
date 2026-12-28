// Mağazada gezerken kataloğa dahil oyunlara "Plus Extra" / "Plus Deluxe" etiketi koyar.
(async () => {
  const { api, getCountry, getExtraOnly, onSettingsChange } = PSPlusPage;

  const NAMES_URL = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/";
  const BATCH = 50;
  const TYPE_GAME = 0;
  const MIN_WIDTH = 130;
  const MIN_HEIGHT = 40;
  // Yatay listelerde etiketin gideceği, oyun adının altındaki satırlar.
  const ROW_SLOTS = ".search_platforms, .tab_item_release_date";
  const RETRY_MS = 30000;

  const pageAppId = Number(location.pathname.match(/^\/app\/(\d+)/)?.[1]);
  const names = new Map(); // appId -> oyun adı; oyun değilse (DLC, müzik...) null
  const cards = new Map(); // bağlantı -> appId
  const visible = new WeakSet();
  let tiers = new Map(); // appId -> "extra" | "top" | null
  let country = await getCountry();
  let extraOnly = await getExtraOnly();
  let running = false;
  let pausedUntil = 0;

  function appIdOf(link) {
    if (link.hostname !== location.hostname) return null;
    const id = Number(link.pathname.match(/^\/app\/(\d+)(?:\/[^/]*)?\/?$/)?.[1]);
    if (!id || id === pageAppId) return null;
    // Demo satırları asıl oyunun sayfasına bağlanır; kartın gerçek numarası data-ds-appid'dedir.
    if (link.dataset.dsAppid && link.dataset.dsAppid !== String(id)) return null;
    return link.matches(".hero_click_overlay") || link.querySelector("img, video") ? id : null;
  }

  function artworkRect(link) {
    const whole = link.getBoundingClientRect();
    const largest = [...link.querySelectorAll("img, video")]
      .map((node) => node.getBoundingClientRect())
      .sort((a, b) => b.width - a.width)[0];
    return { whole, art: largest?.width && largest.height >= MIN_HEIGHT ? largest : whole };
  }

  function render(link) {
    const current = link.querySelector(".psplus-badge");
    const tier = tiers.get(cards.get(link));
    if (!tier || (extraOnly && tier !== "extra")) {
      current?.remove();
      return;
    }
    if (current || !visible.has(link)) return;
    const { whole, art } = artworkRect(link);
    if (art.width < MIN_WIDTH || art.height < MIN_HEIGHT) return;

    const badge = document.createElement("span");
    badge.className = "psplus-badge";
    const label = document.createElement("span");
    label.className = `psplus-badge-${tier}`;
    label.textContent = tier === "extra" ? "Extra" : PSPlusCountries.byCode[country].topTier;
    const text = document.createElement("span");
    text.append("Plus ", label);
    badge.append(text);

    const style = getComputedStyle(link);
    const slot = link.querySelector(ROW_SLOTS);
    // Resim satırın küçük bir kısmıysa bu bir liste satırıdır; etiket resmin değil adın yanına gider.
    const isRow = style.display === "flex" && art.width < whole.width * 0.6;
    if (slot || isRow) {
      badge.classList.add("psplus-badge-inline");
      (slot ?? link).append(badge);
      return;
    }
    badge.style.top = `${Math.max(0, art.top - whole.top) + 4}px`;
    badge.style.right = `${Math.max(0, whole.right - art.right) + 4}px`;
    if (style.position === "static") link.classList.add("psplus-positioned");
    link.append(badge);
  }

  async function fetchNames(ids) {
    const query = {
      ids: ids.map((appid) => ({ appid })),
      context: { language: "english", country_code: "US" },
      data_request: {},
    };
    const url = `${NAMES_URL}?input_json=${encodeURIComponent(JSON.stringify(query))}`;
    const response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    for (const id of ids) names.set(id, null);
    for (const item of (await response.json()).response.store_items ?? []) {
      if (item.name && item.type === TYPE_GAME) names.set(item.appid, item.name);
    }
  }

  // Henüz sonucu bilinmeyen kartları gruplar hâlinde sorar.
  async function resolve() {
    if (running || Date.now() < pausedUntil) return;
    running = true;
    try {
      for (;;) {
        const batch = [...new Set(cards.values())].filter((id) => !tiers.has(id)).slice(0, BATCH);
        if (!batch.length) break;
        const unnamed = batch.filter((id) => !names.has(id));
        if (unnamed.length) await fetchNames(unnamed);

        const asked = country;
        const games = batch.filter((id) => names.get(id)).map((appId) => ({ appId, name: names.get(appId) }));
        const result = games.length ? await api.runtime.sendMessage({ type: "lookupMany", country: asked, games }) : { tiers: {} };
        if (!result || result.error) throw new Error(result?.error ?? "no response");
        if (asked !== country) continue;
        for (const id of batch) tiers.set(id, result.tiers[id] ?? null);
        for (const link of cards.keys()) render(link);
      }
    } catch (error) {
      console.warn("PS Plus etiketleri alınamadı:", error);
      pausedUntil = Date.now() + RETRY_MS;
      setTimeout(resolve, RETRY_MS);
    } finally {
      running = false;
    }
  }

  // Boyut ancak kart ekrandayken bilinir: kapalı sekmeler ve sıradaki slaytlar 0 px görünür.
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      visible.add(target);
      render(target);
    }
  }, { rootMargin: "300px" });

  function scan() {
    for (const link of cards.keys()) {
      if (link.isConnected) continue;
      cards.delete(link);
      observer.unobserve(link);
    }
    for (const link of document.querySelectorAll('a[href*="/app/"]')) {
      const id = appIdOf(link);
      if (cards.get(link) !== (id ?? undefined)) {
        // Steam kartı başka bir oyun için yeniden kullanmış olabilir.
        link.querySelector(".psplus-badge")?.remove();
        if (id) {
          cards.set(link, id);
          observer.observe(link);
        } else {
          cards.delete(link);
          observer.unobserve(link);
        }
      }
      if (id) render(link);
    }
    resolve();
  }

  let timer = null;
  const schedule = () => (timer ??= setTimeout(() => { timer = null; scan(); }, 200));
  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["href"],
  });

  onSettingsChange((next) => {
    extraOnly = next.extraOnly ?? extraOnly;
    if (next.country) {
      country = next.country;
      tiers = new Map();
      pausedUntil = 0;
    }
    for (const link of cards.keys()) render(link);
    resolve();
  });

  scan();
})();
