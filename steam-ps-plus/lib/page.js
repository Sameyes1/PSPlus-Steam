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

  function onSettingsChange(callback) {
    api.storage.onChanged.addListener(({ country, extraOnly }) => {
      const next = {};
      if (byCode[country?.newValue] && country.newValue !== country.oldValue) next.country = country.newValue;
      if (extraOnly && extraOnly.newValue !== extraOnly.oldValue) next.extraOnly = extraOnly.newValue === true;
      if (Object.keys(next).length) callback(next);
    });
  }

  return { api, getCountry, getExtraOnly, onSettingsChange };
})();
