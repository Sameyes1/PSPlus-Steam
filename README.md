# PlayStation Plus on Steam (Firefox eklentisi)

Steam mağaza sayfasının sağ sütununda, oyunun seçilen ülkede PS Plus Extra veya Deluxe/Premium kataloğunda olup olmadığını gösterir. Mağazada gezerken de kataloğa dahil oyunların kartına ya da liste satırına "Plus Extra" / "Plus Deluxe" (bazı ülkelerde "Plus Premium") etiketi koyar. Ülke ve gösterilecek seviyeler (Extra ve Deluxe ya da yalnızca Extra) araç çubuğundaki eklenti menüsünden seçilir.

## Deneme kurulumu

1. Firefox'ta `about:debugging#/runtime/this-firefox` adresini aç.
2. "Geçici Eklenti Yükle" düğmesine bas, `steam-ps-plus/manifest.json` dosyasını seç.
3. Steam'de bir oyun sayfası aç.

Geçici eklenti Firefox kapanınca silinir. Kalıcı kurulum için eklentinin addons.mozilla.org üzerinden imzalanması gerekir.

## Nasıl çalışır

- Liste, PlayStation'ın kendi "Tüm PS Plus oyunları" sayfasının kullandığı adresten ülkeye göre alınır ve 12 saat saklanır. Bu adres belgelenmiş bir API değildir; PlayStation değiştirirse eklentinin güncellenmesi gerekir.
- Steam ile PlayStation ortak oyun kimliği kullanmadığından eşleştirme isimle yapılır. Yanlış ya da eksik eşleşen oyunlar `steam-ps-plus/lib/overrides.js` dosyasına elle eklenir.
- Kartlarda çoğu zaman yalnızca resim olduğundan, oyun adları Steam'in kendi servisinden (api.steampowered.com) toplu olarak sorulur.
- PS Store fiyatı varsayılan olarak kapalıdır. Menüden açılınca `store.playstation.com` ve `web.np.playstation.com` izni istenir; kapalıyken bu adreslere istek gitmez. Yalnızca oyun sayfasında, standart sürümün fiyatı gösterilir. Katalogdaki oyunun fiyatı PS Store sayfasından, diğerleri PS Store aramasından alınır ve bir saat saklanır.
- Dil (Türkçe, İngilizce, Almanca, Fransızca, İspanyolca, Japonca, Korece, Rusça) menüden seçilir ve ülke ayarından bağımsızdır; varsayılanı tarayıcının dilidir. Metinler `lib/i18n.js` içindedir.
- Süreli oyun denemeleri "dahil" sayılmaz. Essential'ın aylık oyunları bu sürümde yoktur.
- PlayStation; Brezilya, Rusya ve Sırbistan için liste yayınlamaz.

## Testler

`node --test`

## Yayın

Yayınlamadan önce [YAYIN-ONCESI.md](YAYIN-ONCESI.md) listesi tamamlanmalı.
