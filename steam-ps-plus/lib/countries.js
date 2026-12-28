// Ülke kodu -> PlayStation sitesindeki dil-ülke kodu ve üst seviyenin o ülkedeki adı.
// Brezilya, Rusya ve Sırbistan yok: PlayStation bu ülkeler için liste yayınlamıyor (404).
// Filipinler ve Vietnam yok: liste dönüyor ama PS Plus bu ülkelerde satılmıyor.
globalThis.PSPlusCountries = (() => {
  const DELUXE =
    "es-ar en-au en-bh es-bo es-cl es-co es-cr es-ec es-sv es-gt es-hn en-hk en-is en-in en-id en-il en-kw en-lb " +
    "en-my es-mx en-nz es-ni en-om es-pa es-py es-pe en-qa en-sa en-sg en-za en-tw en-th en-tr ru-ua en-ae es-uy";
  const PREMIUM =
    "de-at fr-be en-bg en-ca en-hr en-cy en-cz en-dk en-fi fr-fr de-de en-gr en-hu en-ie it-it ja-jp ko-kr de-lu " +
    "en-mt nl-nl en-no en-pl pt-pt en-ro en-si en-sk es-es en-se de-ch en-us en-gb";

  const byCode = {};
  const add = (locales, topTier) => {
    for (const locale of locales.split(" ")) {
      byCode[locale.slice(3).toUpperCase()] = { locale, topTier };
    }
  };
  add(DELUXE, "Deluxe");
  add(PREMIUM, "Premium");

  // PS Store'un o ülkede kullandığı para birimi; ülkenin kendi parasından farklı olabilir (ör. Kuveyt: USD).
  const CURRENCIES = {
    USD: "AR BH BO CL CO CR EC GT KW LB OM PA PE PY QA SV US UY",
    EUR: "AT BE BG CY DE ES FI FR GR HR IE IS IT LU MT NL PT SI SK",
    AED: "AE", AUD: "AU", CAD: "CA", CHF: "CH", CZK: "CZ", DKK: "DK", GBP: "GB", HKD: "HK", HNL: "HN",
    HUF: "HU", IDR: "ID", ILS: "IL", INR: "IN", JPY: "JP", KRW: "KR", MXN: "MX", MYR: "MY", NIO: "NI",
    NOK: "NO", NZD: "NZ", PLN: "PL", RON: "RO", SAR: "SA", SEK: "SE", SGD: "SG", THB: "TH", TL: "TR",
    TWD: "TW", UAH: "UA", ZAR: "ZA",
  };
  for (const [currency, codes] of Object.entries(CURRENCIES)) {
    for (const code of codes.split(" ")) byCode[code].currency = currency;
  }

  // Ülke adları, eklentinin diline göre adlandırılıp sıralanır.
  function list(language) {
    const names = new Intl.DisplayNames([language], { type: "region" });
    return Object.keys(byCode)
      .map((code) => ({ code, name: names.of(code), currency: byCode[code].currency }))
      .sort((a, b) => a.name.localeCompare(b.name, language));
  }

  return { byCode, list, fallback: "TR" };
})();
