const api = globalThis.browser ?? globalThis.chrome;
const { byCode, list, fallback } = PSPlusCountries;
const ORIGIN = { origins: ["https://www.playstation.com/*"] };
const STORE_ORIGINS = { origins: ["https://store.playstation.com/*", "https://web.np.playstation.com/*"] };

const languageSelect = document.getElementById("language");
const select = document.getElementById("country");
const tiers = document.getElementById("tiers");
const tiersText = document.getElementById("tiers-text");
const price = document.getElementById("price");
const member = document.getElementById("member");
const consoles = document.getElementById("consoles");
const allow = document.getElementById("allow");
const refresh = document.getElementById("refresh");
const status = document.getElementById("status");

let language = "en";
const t = (key, values) => PSPlusI18n.translate(language, key, values);

function applyLanguage(saved) {
  language = PSPlusI18n.resolve(saved, api.i18n.getUILanguage());
  document.documentElement.lang = language;
  for (const node of document.querySelectorAll("[data-i18n]")) node.textContent = t(node.dataset.i18n);
  for (const node of document.querySelectorAll("[data-i18n-title]")) node.title = t(node.dataset.i18nTitle);
  for (const node of document.querySelectorAll("[data-i18n-label]")) node.setAttribute("aria-label", t(node.dataset.i18nLabel));

  languageSelect.replaceChildren(new Option(t("languageAuto"), "auto"));
  for (const { code, name } of PSPlusI18n.languages) languageSelect.append(new Option(name, code));
  languageSelect.value = PSPlusI18n.languages.some(({ code }) => code === saved) ? saved : "auto";

  const country = select.value;
  select.replaceChildren(...list(language).map(({ code, name, currency }) => new Option(`${name} / ${currency}`, code)));
  if (country) select.value = country;
}

// Üst seviyenin adı ülkeye göre Deluxe ya da Premium.
function showTierNames() {
  tiers.options[0].textContent = `Extra / ${byCode[select.value].topTier}`;
  tiersText.replaceChildren(...PSPlusI18n.tierNodes(tiers.selectedOptions[0].textContent));
}

async function showStatus() {
  const key = `catalog:${select.value}`;
  const catalog = (await api.storage.local.get(key))[key];
  status.textContent = catalog
    ? t("status", { count: catalog.items.length, date: new Date(catalog.fetchedAt).toLocaleString(language) })
    : t("statusEmpty");
}

// Dil yalnızca metinleri değiştirir; ülke ve fiyatlar aynı kalır.
languageSelect.addEventListener("change", async () => {
  applyLanguage(languageSelect.value);
  showTierNames();
  await api.storage.local.set({ language: languageSelect.value });
  showStatus();
});

select.addEventListener("change", async () => {
  showTierNames();
  await api.storage.local.set({ country: select.value });
  showStatus();
});

tiers.addEventListener("change", () => {
  showTierNames();
  api.storage.local.set({ extraOnly: tiers.value === "extra" });
});

// İzin yalnızca ayar açılırken istenir; reddedilirse kutu işaretsiz kalır.
price.addEventListener("change", async () => {
  if (price.checked) price.checked = await api.permissions.request(STORE_ORIGINS);
  member.disabled = consoles.disabled = !price.checked;
  await api.storage.local.set({ showPrice: price.checked });
});

consoles.addEventListener("change", () => api.storage.local.set({ bothConsoles: consoles.value === "both" }));

member.addEventListener("change", () => api.storage.local.set({ memberPrice: member.checked }));

allow.addEventListener("click", async () => {
  allow.hidden = await api.permissions.request(ORIGIN);
});

refresh.addEventListener("click", async () => {
  refresh.disabled = true;
  status.textContent = t("refreshing");
  const result = await api.runtime.sendMessage({ type: "refresh", country: select.value });
  if (result?.error) status.textContent = t("refreshError");
  else await showStatus();
  refresh.disabled = false;
});

async function openFeedback(type) {
  const technical = await PSPlusFeedback.technicalAllowed(api);
  await api.tabs.create({
    url: PSPlusFeedback.url({
      type,
      technical: technical && {
        Country: select.value,
        Language: language,
        Games: tiers.value === "extra" ? "Extra only" : "all",
        Prices: price.checked ? `${consoles.value === "both" ? "PS4/PS5" : "PS5"}${member.checked ? ", member" : ""}` : "off",
        Version: api.runtime.getManifest().version,
      },
    }),
  });
  window.close();
}
document.getElementById("bug").addEventListener("click", () => openFeedback("bug"));
document.getElementById("request").addEventListener("click", () => openFeedback("request"));

(async () => {
  applyLanguage((await api.storage.local.get("language")).language);
  const { country } = await api.storage.local.get("country");
  select.value = byCode[country] ? country : fallback;
  const { extraOnly } = await api.storage.local.get("extraOnly");
  tiers.value = extraOnly === true ? "extra" : "all";
  const { showPrice } = await api.storage.local.get("showPrice");
  price.checked = showPrice === true && (await api.permissions.contains(STORE_ORIGINS));
  consoles.value = (await api.storage.local.get("bothConsoles")).bothConsoles === true ? "both" : "ps5";
  member.checked = (await api.storage.local.get("memberPrice")).memberPrice === true;
  member.disabled = consoles.disabled = !price.checked;
  document.getElementById("version").textContent = `v${api.runtime.getManifest().version}`;
  showTierNames();
  document.querySelector(".note").hidden = !(await PSPlusFeedback.technicalAllowed(api));
  allow.hidden = await api.permissions.contains(ORIGIN);
  showStatus();
})();
