// İsimle doğru eşleşmeyen oyunlar. Anahtar: Steam uygulama no, değer: PlayStation concept no.
globalThis.PSPlusOverrides = {
  // PlayStation'da farklı bir adla ya da bir paketin içinde bulunanlar.
  same: {
    2280: [233884, 233883], // DOOM + DOOM II
    33230: [225519], // Assassin's Creed II -> The Ezio Collection
    48190: [225519], // Assassin's Creed Brotherhood -> The Ezio Collection
    201870: [225519], // Assassin's Creed Revelations -> The Ezio Collection
    220240: [231486], // Far Cry 3
    233270: [10003269], // Far Cry 3 - Blood Dragon
    282070: [10003699], // This War of Mine
    311560: [230095], // Assassin's Creed Rogue
    359550: [203897], // Rainbow Six Siege
    367520: [232654], // Hollow Knight
    379720: [201101], // DOOM (2016); "DOOM (1993)" ile karışmasın
    391220: [221750], // Rise of the Tomb Raider
    440900: [231261], // Conan Exiles
    534380: [232374], // Dying Light 2
    535930: [234969], // Two Point Hospital
    640590: [228782], // The LEGO NINJAGO Movie Video Game
    688420: [231064], // Bad North
    740130: [234823], // Tales of Arise
    803600: [200972], // Disgaea 5
    859570: [10001738], // Secret Neighbor
    1392960: [10003254], // STORY OF SEASONS: Pioneers of Olive Town
    1721470: [10009028], // Poppy Playtime
    2369390: [233961], // Far Cry 6
    3365050: [10005432], // Atelier Ryza 3
    4249110: [10005150], // Resident Evil 2 (1998)
  },
  // Fiyat ararken Steam'deki ad yerine kullanılacak ad.
  searchAs: {
    271590: "Grand Theft Auto V", // GTA V Legacy
    3240220: "Grand Theft Auto V", // GTA V Enhanced
    2357570: "Overwatch", // Overwatch 2
    292030: "The Witcher 3: Wild Hunt — Remastered",
    1325200: "Nioh 2 Remastered – The Complete Edition",
  },
  // Arama yanıt vermeyince kullanılan listede (concepts.js) olmayanlar.
  concepts: {
    319630: 202416, // Life is Strange - Episode 1
    447530: 233423, // VA-11 Hall-A
    675010: 230052, // MudRunner
  },
  // Başka bir oyunla aynı sayfada satılanlar: yalnızca adı birebir aynı ürünün fiyatı alınır.
  insideConcept: {
    1404210: 209441, // Red Dead Online, Red Dead Redemption 2 sayfasında
    1922560: 203427, // Plants vs. Zombies GW2: Deluxe Edition, standart sürümün sayfasında
  },
  // Adı aynı ama başka oyun: Steam'deki yeniden yapım, PS Plus'taki PS1 klasiği.
  different: {
    883710: [10005150], // Resident Evil 2 (2019)
    1255560: [10008667], // Myst (2021)
    1712350: [10008668], // Riven (2024)
  },
};
