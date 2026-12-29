<div align="center">

<img src="steam-ps-plus/icons/icon.svg" width="140" height="140" alt="">

# PlayStation Plus on Steam

See right on the Steam store whether a game is in the PlayStation Plus<br>**Extra** or **Deluxe/Premium** catalog of your country.

![Firefox 140+](https://img.shields.io/badge/Firefox-140%2B-0070d1) [![Chrome 120+](https://img.shields.io/badge/Chrome-120%2B-0070d1)](https://chromewebstore.google.com/detail/playstation-plus-on-steam/dbgcdoobjlolgipnapddoifiocpphomj) [![MIT license](https://img.shields.io/badge/license-MIT-ffce21)](LICENSE)

[Features](#-features) · [Screenshots](#-screenshots) · [Download](#-download) · [Settings](#-settings) · [Privacy](#-permissions-and-privacy) · [Feedback](#-feedback)

<img src="docs/included.png" width="800" alt="The box on a game's Steam page shows that the game is included with PS Plus Extra and Premium, for PS4 and PS5.">

</div>

> [!NOTE]
> This is an unofficial project. It is not affiliated with, endorsed by, or sponsored by Sony Interactive Entertainment or Valve. PlayStation, PlayStation Plus and Steam are trademarks of their respective owners.

## ✨ Features

- 🎮 **Game pages:** a box in the right column shows whether the game is included, in which tier, and for which console (PS4/PS5), with a link to its PS Store page.
- 🔎 **While browsing:** included games get a small "Plus Extra" or "Plus Deluxe" label ("Plus Premium" in some countries) on store cards and list rows.
- 💰 **PS Store price (optional):** shows the standard edition's price and any discount on game pages, including for games that are not in the PS Plus catalog. Off by default. You can also show separate PS4 and PS5 prices, and the lower price PS Plus members get, when there is one. If a game has a PS Store page but no price yet, such as an unreleased game, the box still links to the page.
- 🌍 **67 countries:** catalogs and prices follow the country you pick.
- 💬 **8 languages:** independent of the country, so you can check another country's prices without changing the interface.

## 📸 Screenshots

| While browsing | PS Store prices | Settings |
| :---: | :---: | :---: |
| [![Labels mark included games on store cards.](docs/browsing.png)](docs/browsing.png) | [![The box shows PS4, PS5 and PS Plus member prices.](docs/prices.png)](docs/prices.png) | [![The menu has country, language, tier and price settings.](docs/settings.png)](docs/settings.png) |

The images use example data.

## 💾 Download

| Store | Status |
| --- | --- |
| Firefox Add-ons | ⏳ Waiting for review |
| Chrome Web Store | ✅ [Install for Chrome](https://chromewebstore.google.com/detail/playstation-plus-on-steam/dbgcdoobjlolgipnapddoifiocpphomj) |

The Firefox link will be added here once the extension is approved. Until then, you can load it in Firefox from this repository. Store versions may be slightly behind the code here while an update is being reviewed.

## 📁 Install from this repository

### Firefox

You need Firefox 140 or later:

1. Download or clone this repository.
2. Open `about:debugging#/runtime/this-firefox` in Firefox.
3. Click **Load Temporary Add-on…** and select `steam-ps-plus/manifest.json`.
4. Open any game page on the [Steam store](https://store.steampowered.com/).

Firefox removes temporary add-ons when it closes, so you need to load it again after a restart.

### Chrome

You need Chrome 120 or later and [Node.js](https://nodejs.org/):

1. Download or clone this repository and run `node chrome/build.mjs`.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the `dist/chrome` folder.
4. Open any game page on the [Steam store](https://store.steampowered.com/).

## 🌐 Browsers

- Mozilla Firefox 140 or later
- Google Chrome 120 or later

Other Chromium browsers, such as Edge, Brave, Opera and Vivaldi, may work with the Chrome version but have not been tested.

## 💬 Languages

English, Türkçe, Deutsch, Français, Español, 日本語, 한국어, Русский

## 🔧 Settings

Click the extension's toolbar icon to change these. The menu also shows the installed version, which is useful when reporting a problem.

| Setting | Default |
| --- | --- |
| Language | Browser language, or English if it is not supported |
| PS Plus and price country | The country Steam detects, or Türkiye if it is not supported |
| Games to show (Extra and Deluxe/Premium, or Extra only) | Both tiers |
| Show PS Store price on game pages | Off |
| Prices for (PS5 only, or PS4 and PS5) | PS5 only; the PS4 price is used if there is no PS5 version |
| Also show PS Plus member price | Off |

## 🔒 Permissions and privacy

The extension has no server of its own and collects no analytics. Settings, cached lists and recently viewed prices stay in your browser. It contacts only these services:

| Address | Why | When |
| --- | --- | --- |
| `www.playstation.com` | PS Plus catalog of the selected country | When the cached list is missing or older than 12 hours, or when you refresh it |
| `www.playstation.com` | PlayStation page of the current game, to find its price | Only if you turn on prices, PS Store search does not respond, and the game is not in the bundled list |
| `api.steampowered.com` | English names of the games shown on store cards | While browsing the Steam store |
| `store.steampowered.com` | English name of the current game | On game pages, if Steam is not in English or Turkish |
| `store.playstation.com`, `web.np.playstation.com` | Price of the current game; its name may be sent to PS Store search | Only if you turn on prices |

The browser asks for access to the two PS Store addresses when you turn on prices. While the setting is off, no request is sent to them.

The "Wrong?" link on game pages and the "Report a bug" / "Send a request" buttons in the menu open a Google Form. Only when you click one, the form opens, pre-filled with the game's name, its Steam link and the result shown if you came from a game page. The extension version and your settings are added too; in Firefox, only if you allowed "technical and interaction data". Nothing is submitted until you press Submit, but Google receives the pre-filled values when the form opens.

The full text is in the [privacy policy](PRIVACY.md).

## 💡 How it works

- **Catalog:** the list comes from the same address PlayStation's own "all PS Plus games" page uses. It is not a documented API, so the extension may need an update if PlayStation changes it.
- **Matching:** Steam and PlayStation share no common game ID, so games are matched by name. There is no "close enough" matching, because a wrong "included" is worse than a missing one. Exceptions are listed by hand in [`overrides.js`](steam-ps-plus/lib/overrides.js).
- **Prices:** games in the catalog are read from their PS Store page; others are found through PS Store search. PS Store search currently rejects requests from the browser inside the Steam client; there, the game is found through a bundled list, built from [Wikidata](https://www.wikidata.org/) (CC0) and PS Store, or its page on playstation.com. If neither has the game, the box links to the PS Store search page instead of showing a price. PS Plus member prices come from the same pages. Prices are cached for one hour; a "no price" result for five minutes.

## 🚧 Known limitations

- PS Plus Essential monthly games are not covered, and time-limited game trials do not count as included.
- Brazil, Russia and Serbia are missing because PlayStation publishes no list for them. The Philippines and Vietnam are missing because PS Plus is not sold there.
- Only the standard edition's price is shown. If a game is sold only as another edition or under a different name, its price may be missing.
- Discounts tied to other subscriptions, such as EA Play, are not shown.

## 📝 Feedback

- **Wrong or missing game:** use the "Wrong?" link in the box on the game's page.
- **Bugs and requests:** use the buttons in the extension's menu or [open an issue](https://github.com/Sameyes1/PSPlus-Steam/issues).
- **Email:** sameyes.dev@gmail.com

## 💻 Development

There are no dependencies. Firefox runs the `steam-ps-plus` folder as it is; `node chrome/build.mjs` creates the Chrome package from the same code in `dist/`. Run the tests with [Node.js](https://nodejs.org/):

```sh
node --test
```

| Path | Contents |
| --- | --- |
| `steam-ps-plus/background.js` | Downloads and caches catalogs and prices |
| `steam-ps-plus/content.js` | Box on game pages |
| `steam-ps-plus/lib/feedback.js` | Address of the pre-filled feedback form |
| `steam-ps-plus/badges.js` | Labels on store cards and list rows |
| `steam-ps-plus/popup/` | Settings menu |
| `steam-ps-plus/lib/` | Countries, name matching, price selection and translations |
| `chrome/` | Chrome package builder and PNG icons |
| `docs/` | Images used on this page |
| `tools/update-concepts.mjs` | Updates the bundled list of PS Store game IDs from Wikidata; missing IDs are looked up on PS Store |
| `tools/concepts-file.mjs` | Writes that list in its compact format |
| `tests/` | Tests |

To add a language, add a block to [`i18n.js`](steam-ps-plus/lib/i18n.js) and a matching `_locales/<code>/messages.json`; the tests check that no text is missing. Corrections to existing translations are welcome.

Code comments are in Turkish.

## 📄 License

[MIT](LICENSE)
