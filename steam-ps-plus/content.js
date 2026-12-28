(async () => {
  const { api, getCountry, getExtraOnly, onSettingsChange } = PSPlusPage;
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
  box.append(title, body);
  column.prepend(box);

  let country = await getCountry();
  let extraOnly = await getExtraOnly();
  const name = await gameName();

  function show(state, heading, ...content) {
    box.dataset.state = state;
    title.textContent = heading;
    body.replaceChildren(...content);
  }

  function showError(code) {
    const retry = el("button", "psplus-retry", "Tekrar dene");
    retry.type = "button";
    retry.addEventListener("click", update);
    const [heading, text] = code === "permission"
      ? ["PS Plus: izin gerekli", "Tarayıcı çubuğundaki eklenti simgesine tıklayıp playstation.com erişimine izin ver."]
      : ["PS Plus: liste alınamadı", "PlayStation kataloğuna ulaşılamadı."];
    show("error", heading, el("div", "psplus-label", text), retry);
  }

  function showResult({ match, stale, fetchedAt }) {
    const { locale, topTier } = byCode[country];
    const content = [];
    const included = match && (!extraOnly || match.item.tier === "extra");
    if (included) {
      const { item } = match;
      content.push(el("div", "psplus-tier", item.tier === "extra" ? `Extra ve ${topTier}` : `Yalnızca ${topTier}`));
      const devices = el("div", "psplus-devices");
      for (const device of [...item.devices].sort()) {
        const chip = el("span", "psplus-device", device);
        chip.dataset.device = device;
        devices.append(chip);
      }
      if (item.devices.length) content.push(devices);
      const link = el("a", "psplus-link", "Store");
      link.href = `https://store.playstation.com/${locale}/concept/${item.id}`;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      content.push(link);
    } else if (extraOnly) {
      content.push(el("div", "psplus-label", match ? `Yalnızca ${topTier} kataloğunda var.` : "Extra kataloğunda bulunamadı."));
    } else {
      content.push(el("div", "psplus-label", `Extra ve ${topTier} kataloğunda bulunamadı.`));
    }
    if (stale) {
      content.push(el("div", "psplus-label", `Liste güncellenemedi, ${new Date(fetchedAt).toLocaleDateString("tr")} tarihli liste kullanılıyor.`));
    }
    const missing = extraOnly ? "Plus Extra'ya Dahil Değil" : "PS Plus'a Dahil Değil";
    show(included ? "included" : "missing", included ? "PS Plus'a Dahil" : missing, ...content);
  }

  let latest = 0;
  async function update() {
    const request = ++latest;
    show("loading", "PS Plus", el("div", "psplus-label", "Kontrol ediliyor…"));
    let result;
    try {
      result = await api.runtime.sendMessage({ type: "lookup", country, name, appId });
    } catch {
      result = { error: "network" };
    }
    // Ülke hızlıca değiştirilirse eski yanıt yenisinin üstüne yazmasın.
    if (request !== latest) return;
    if (!result || result.error) showError(result?.error);
    else showResult(result);
  }

  onSettingsChange((next) => {
    country = next.country ?? country;
    extraOnly = next.extraOnly ?? extraOnly;
    update();
  });

  update();
})();
