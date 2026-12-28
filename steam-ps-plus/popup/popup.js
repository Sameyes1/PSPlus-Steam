const api = globalThis.browser ?? globalThis.chrome;
const { byCode, list, fallback } = PSPlusCountries;
const ORIGIN = { origins: ["https://www.playstation.com/*"] };

const select = document.getElementById("country");
const tiers = document.getElementById("tiers");
const allow = document.getElementById("allow");
const refresh = document.getElementById("refresh");
const status = document.getElementById("status");

// Üst seviyenin adı ülkeye göre Deluxe ya da Premium.
function showTierNames() {
  tiers.options[0].textContent = `Extra ve ${byCode[select.value].topTier}`;
}

async function showStatus() {
  const key = `catalog:${select.value}`;
  const catalog = (await api.storage.local.get(key))[key];
  status.textContent = catalog
    ? `${catalog.items.length} kayıt, son güncelleme: ${new Date(catalog.fetchedAt).toLocaleString("tr")}`
    : "Bu ülkenin listesi ilk oyun sayfasında indirilecek.";
}

select.addEventListener("change", async () => {
  showTierNames();
  await api.storage.local.set({ country: select.value });
  showStatus();
});

tiers.addEventListener("change", () => api.storage.local.set({ extraOnly: tiers.value === "extra" }));

allow.addEventListener("click", async () => {
  allow.hidden = await api.permissions.request(ORIGIN);
});

refresh.addEventListener("click", async () => {
  refresh.disabled = true;
  status.textContent = "Yenileniyor…";
  const result = await api.runtime.sendMessage({ type: "refresh", country: select.value });
  if (result?.error) status.textContent = "Liste alınamadı, daha sonra tekrar dene.";
  else await showStatus();
  refresh.disabled = false;
});

(async () => {
  for (const { code, name } of list) select.append(new Option(name, code));
  const { country } = await api.storage.local.get("country");
  select.value = byCode[country] ? country : fallback;
  const { extraOnly } = await api.storage.local.get("extraOnly");
  tiers.value = extraOnly === true ? "extra" : "all";
  showTierNames();
  allow.hidden = await api.permissions.contains(ORIGIN);
  showStatus();
})();
