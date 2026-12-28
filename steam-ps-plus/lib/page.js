// Steam sayfasında çalışan iki betiğin ortak kısmı.
globalThis.PSPlusPage = (() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const { byCode, fallback } = PSPlusCountries;

  function steamCountry() {
    try {
      return JSON.parse(document.getElementById("application_config").dataset.config).COUNTRY;
    } catch {
      return null;
    }
  }

  // Menüden seçilen ülke; hiç seçilmediyse Steam'in gördüğü ülke.
  async function getCountry() {
    const { country: saved } = await api.storage.local.get("country");
    if (byCode[saved]) return saved;
    const detected = steamCountry();
    const country = byCode[detected] ? detected : fallback;
    await api.storage.local.set({ country });
    return country;
  }

  // Menüdeki "Yalnızca Extra" seçeneği; varsayılan olarak iki seviye de gösterilir.
  async function getExtraOnly() {
    return (await api.storage.local.get("extraOnly")).extraOnly === true;
  }

  // PS Store fiyatı; kullanıcı menüden açmadıkça kapalıdır.
  async function getShowPrice() {
    return (await api.storage.local.get("showPrice")).showPrice === true;
  }

  // Menüden seçilen dil; ülke ayarından bağımsızdır.
  async function getLanguage() {
    return PSPlusI18n.resolve((await api.storage.local.get("language")).language, api.i18n.getUILanguage());
  }

  function onSettingsChange(callback) {
    api.storage.onChanged.addListener(({ country, extraOnly, showPrice, memberPrice, bothConsoles, language }) => {
      const next = {};
      if (byCode[country?.newValue] && country.newValue !== country.oldValue) next.country = country.newValue;
      if (extraOnly && extraOnly.newValue !== extraOnly.oldValue) next.extraOnly = extraOnly.newValue === true;
      if (showPrice && showPrice.newValue !== showPrice.oldValue) next.showPrice = showPrice.newValue === true;
      if (memberPrice && memberPrice.newValue !== memberPrice.oldValue) next.memberPrice = memberPrice.newValue === true;
      if (bothConsoles && bothConsoles.newValue !== bothConsoles.oldValue) next.bothConsoles = bothConsoles.newValue === true;
      if (language && language.newValue !== language.oldValue) {
        next.language = PSPlusI18n.resolve(language.newValue, api.i18n.getUILanguage());
      }
      if (Object.keys(next).length) callback(next);
    });
  }

  return { api, getCountry, getExtraOnly, getShowPrice, getLanguage, onSettingsChange };
})();
