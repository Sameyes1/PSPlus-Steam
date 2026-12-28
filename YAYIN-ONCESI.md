# Yayınlamadan önce

Eklenti herkese açık yayınlanmadan önce bu listenin tamamı kontrol edilecek. Karar: telif ya da tescilli marka konusunda sorun çıkarabilecek hiçbir şey kalmayacak.

## Logolar ve görseller

- [ ] Pakette Sony, PlayStation, Valve ya da Steam logosu yok (CSS içine gömülü görseller dahil).
- [x] Eklentinin ikonu ve etiketlerdeki sarı artı işareti kalıyor (karar: proje sahibi, 28.12.2026).
- [ ] Mağaza sayfasına konacak ekran görüntülerindeki oyun görselleri değerlendirildi.

## İsimler

- [x] Eklentinin adı "PlayStation Plus on Steam". Benzer eklentilere bakıldı, ad uygun bulundu (karar: proje sahibi, 28.12.2026).
- [ ] "Steam", "PS Plus", "PlayStation" yalnızca eklentinin ne yaptığını anlatmak için geçiyor.
- [ ] Tanıtım metninde ve README'de "Sony Interactive Entertainment ve Valve ile bağlantılı değildir, onlar tarafından onaylanmamıştır" notu var. (README'ye eklendi; tanıtım metni yazılınca ona da eklenecek.)

## Kurallar ve veri kaynakları

- [ ] Mozilla'nın güncel eklenti ve marka kuralları okundu.
- [ ] PlayStation ve Steam'in kullanım koşulları, verinin alınma şekli açısından okundu (playstation.com oyun listesi belgelenmiş bir API değil).
- [ ] Gizlilik açıklaması yazıldı: kullanıcı verisi toplanmıyor; playstation.com ve api.steampowered.com adreslerine istek gidiyor. Fiyat ayarı açıksa bakılan oyunun adı PS Store aramasına da gidiyor. "Hatalı mı?" bağlantısı ve menüdeki bildirim düğmeleri, basılınca dolu bir Google Form açıyor: oyun adı, gösterilen sonuç, ayarlar ve eklenti sürümü Google'a gidiyor.
- [ ] `manifest.json` içindeki veri beyanı (`data_collection_permissions`, şu an `none`) Mozilla'nın güncel kurallarına göre yeniden değerlendirildi: hem Google Form bağlantısı hem fiyat ayarı için.

## Teknik

- [ ] `manifest.json` içindeki geçici kimlik (`steam-ps-plus@extension.local`) kalıcı bir kimlikle değiştirildi.
- [ ] Lisans seçildi.

Bu liste hukuki danışmanlık yerine geçmez; ciddi bir şüphe kalırsa bir uzmana sorulmalı.
