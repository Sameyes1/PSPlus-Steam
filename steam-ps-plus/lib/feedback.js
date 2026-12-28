// Geri bildirim formunun önceden doldurulmuş adresi. Hiçbir şey kendiliğinden gönderilmez;
// adres yalnızca kullanıcı bağlantıya ya da düğmeye basınca açılır.
globalThis.PSPlusFeedback = (() => {
  const FORM = "https://docs.google.com/forms/d/e/1FAIpQLSeNOA2p-edeOd-e6zFgTG1RKUGyHAr_Gzjj9pDfkbmHrekjbQ/viewform";
  // Değerler formdaki seçeneklerle birebir aynı olmalı; formda değişirse burada da değişmeli.
  const TYPES = { bug: "Bug / Hata", request: "Request / İstek" };

  // Sürüm ve ayarlar "teknik veri" sayılır; yalnızca kullanıcı Firefox'ta buna izin verdiyse eklenir.
  // İzin sayfa betiklerinden okunamaz, onlar arka plana sorar.
  // Chrome'da böyle bir izin yoktur; orada neyin ekleneceği düğmelerin altında yazar.
  async function technicalAllowed(api) {
    if (!api.runtime.getManifest().browser_specific_settings) return true;
    const { data_collection: granted = [] } = await api.permissions.getAll();
    return granted.includes("technicalAndInteraction");
  }

  // `info` oyunla ilgili bilgiler, `technical` sürüm ve ayarlar (izin yoksa verilmez).
  function url({ type, game, info, technical }) {
    const query = new URLSearchParams({ usp: "pp_url", "entry.1120898803": TYPES[type] });
    if (game) query.set("entry.631101854", game);
    const lines = Object.entries({ ...info, ...technical }).filter(([, value]) => value).map(([key, value]) => `${key}: ${value}`);
    if (lines.length) query.set("entry.1559325408", lines.join("\n"));
    return `${FORM}?${query}`;
  }

  // Kutuda görünen fiyatın kısa özeti.
  function priceSummary(price) {
    if (!price || price.disabled) return "off";
    if (price.none) return "not found";
    if (price.error) return "error";
    return price.offers.map(({ consoles, base, final, free, member }) => {
      const amount = free ? "free" : final === base ? final : `${final} (${base})`;
      return `${consoles.join("/")} ${amount}${member ? `, PS Plus ${member.final}` : ""}`.trim();
    }).join("; ");
  }

  return { url, priceSummary, technicalAllowed };
})();
