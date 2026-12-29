(async () => {
  const { api, getCountry, getExtraOnly, getShowPrice, getLanguage, onSettingsChange } = PSPlusPage;
  const { byCode } = PSPlusCountries;

  const appId = Number(location.pathname.match(/^\/app\/(\d+)/)?.[1]);
  const nameElement = document.querySelector("#appHubAppName, .apphub_AppName");
  const column = document.querySelector(".page_content.middle_page .rightcol.game_meta_data, .rightcol.game_meta_data");
  if (!appId || !nameElement || !column || document.getElementById("psplus-box")) return;
  // DLC ve müzik albümleri PS Plus kataloğunda ayrı yer almaz; "yok" demek yanıltıcı olur.
  if (document.querySelector(".game_area_dlc_bubble, .game_area_soundtrack_bubble")) return;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  // Steam bazı dillerde oyun adını çevirir (ör. Çince); PlayStation listesiyle İngilizce ad eşleşir.
  async function gameName() {
    const shown = nameElement.textContent.trim();
    if (/^(en|tr)\b/.test(document.documentElement.lang)) return shown;
    try {
      const response = await fetch(`/api/appdetails?appids=${appId}&filters=basic&l=english`);
      return (await response.json())[appId].data.name || shown;
    } catch {
      return shown;
    }
  }

  const box = el("div", "block");
  box.id = "psplus-box";
  const title = el("div", "psplus-title");
  const body = el("div", "psplus-body");
  const heading = el("span");
  const report = el("a", "psplus-report");
  report.target = "_blank";
  report.rel = "noopener noreferrer";
  title.append(heading, report);
  box.append(title, body);
  column.prepend(box);

  let country = await getCountry();
  let extraOnly = await getExtraOnly();
  let showPrice = await getShowPrice();
  let language = await getLanguage();
  const t = (key, values) => PSPlusI18n.translate(language, key, values);
  const name = await gameName();

  function show(state, text, ...content) {
    box.dataset.state = state;
    heading.textContent = text;
    report.hidden = state === "loading";
    body.replaceChildren(...content);
  }

  // "Hatalı mı?" bağlantısı: form, kutuda o an görünen sonuçla dolu açılır.
  function updateReport(technicalAllowed, result, price) {
    const item = result?.match?.item;
    report.textContent = t("reportLink");
    report.title = t("reportNote");
    report.href = PSPlusFeedback.url({
      type: "bug",
      game: name,
      info: {
        Steam: `https://store.steampowered.com/app/${appId}/`,
        "PS Plus": item ? `${item.tier === "extra" ? "Extra" : byCode[country].topTier}, ${item.names[0]} (${item.id})` : result?.error ? "error" : "not included",
        Price: PSPlusFeedback.priceSummary(price),
      },
      technical: technicalAllowed && {
        Country: country,
        Language: language,
        "Extra only": extraOnly && "yes",
        Version: api.runtime.getManifest().version,
      },
    });
  }

  function showError(code) {
    const retry = el("button", "psplus-retry", t("retry"));
    retry.type = "button";
    retry.addEventListener("click", update);
    const [errorTitle, text] = code === "permission"
      ? [t("permissionTitle"), t("permissionText")]
      : [t("listErrorTitle"), t("listErrorText")];
    show("error", errorTitle, el("div", "psplus-label", text), retry);
  }

  function storeRow(url) {
    const row = el("div", "psplus-store");
    const link = el("a", "psplus-link", "Store");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    row.append(link);
    return row;
  }

  function renderPrice(price) {
    if (!price || price.disabled) return;
    let row = body.querySelector(".psplus-store");
    if (price.none || price.error) {
      if (price.url && !row) body.append(storeRow(price.url));
      const text = t(price.error ? "priceError" : "priceNone");
      body.append(el("div", "psplus-label", text));
      return;
    }
    const { offers, labelConsoles } = price;
    if (!row) body.append((row = storeRow(offers[0].url)));
    for (const offer of offers) {
      // Tek fiyat "Store" bağlantısının yanında, PS4 ve PS5 fiyatları ayrıysa altında birer satırdır.
      const line = offers.length === 1 ? row : el("div", "psplus-offer");
      if (line !== row) body.append(line);
      const chips = () => (labelConsoles ? offer.consoles.map(deviceChip) : []);
      line.append(...chips());
      line.append(...amount(offer));
      if (offer.member) line.after(memberRow(offer.member, chips()));
    }
  }

  function deviceChip(device) {
    const chip = el("span", "psplus-device", device);
    chip.dataset.device = device;
    return chip;
  }

  function amount({ free, base, final, percent }) {
    if (free) return [el("span", "psplus-price", t("free"))];
    const parts = [];
    if (final !== base) {
      if (percent) parts.push(el("span", "psplus-percent", percent));
      parts.push(el("s", "psplus-old-price", base));
    }
    return [...parts, el("span", "psplus-price", final)];
  }

  function memberRow({ final, percent }, chips) {
    const row = el("div", "psplus-member");
    row.append(el("span", "psplus-member-label", "PS Plus"), ...chips);
    if (percent) row.append(el("span", "psplus-percent", percent));
    row.append(el("span", "psplus-price", final));
    return row;
  }

  function showResult({ match, stale, fetchedAt }) {
    const { locale, topTier } = byCode[country];
    const content = [];
    const included = match && (!extraOnly || match.item.tier === "extra");
    if (included) {
      const { item } = match;
      const tier = el("div", "psplus-tier");
      const tierText = el("span");
      tierText.append(...PSPlusI18n.tierNodes(item.tier === "extra" ? `Extra / ${topTier}` : t("tierTop", { top: topTier })));
      tier.append(tierText);
      tier.append(...[...item.devices].sort().map(deviceChip));
      content.push(tier);
      content.push(storeRow(`https://store.playstation.com/${locale}/concept/${item.id}`));
    } else if (extraOnly) {
      content.push(el("div", "psplus-label", t(match ? "onlyInTop" : "notFoundExtra", { top: topTier })));
    } else {
      content.push(el("div", "psplus-label", t("notFoundBoth", { top: topTier })));
    }
    if (stale) {
      content.push(el("div", "psplus-label", t("stale", { date: new Date(fetchedAt).toLocaleDateString(language) })));
    }
    const missing = t(extraOnly ? "notIncludedExtra" : "notIncluded");
    show(included ? "included" : "missing", included ? t("included") : missing, ...content);
  }

  const ask = async (type) => api.runtime.sendMessage({ type, country, name, appId });

  let latest = 0;
  async function update() {
    const request = ++latest;
    show("loading", "PS Plus", el("div", "psplus-label", t("checking")));
    // Fiyat, PS Plus sonucu beklenmeden istenir; kutuya yine ondan sonra yazılır.
    const pricing = showPrice && ask("price").catch(() => ({ error: "network" }));
    let result;
    try {
      result = await ask("lookup");
    } catch {
      result = { error: "network" };
    }
    // Ülke hızlıca değiştirilirse eski yanıt yenisinin üstüne yazmasın.
    if (request !== latest) return;
    if (!result || result.error) showError(result?.error);
    else showResult(result);
    const technicalAllowed = await ask("technicalAllowed").catch(() => false);
    if (request !== latest) return;
    updateReport(technicalAllowed, result);

    if (!pricing) return;
    const price = await pricing;
    if (request !== latest) return;
    renderPrice(price);
    updateReport(technicalAllowed, result, price);
  }

  onSettingsChange((next) => {
    country = next.country ?? country;
    extraOnly = next.extraOnly ?? extraOnly;
    showPrice = next.showPrice ?? showPrice;
    language = next.language ?? language;
    update();
  });

  update();
})();
