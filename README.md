# DynaDock (Chrome Extension)

Hər səhifənin yuxarısında iPhone-dakı kimi "Dynamic Island" göstərir. Üzərinə mouse gətirəndə açılır.

## Nə edir

- **🎵 Musiqi** — YouTube, YouTube Music, Spotify və SoundCloud-da çalan mahnını göstərir
  (başqa tabda çalsa belə). Buradan ⏮ ⏯ ⏭ idarə edə bilirsən, "tabına keç" ilə həmin taba keçirsən.
- **📋 Bufer** — səhifədə kopyaladığın mətnlər avtomatik tarixçəyə düşür.
  Screenshot və ya kopyalanmış şəkil üçün **«Buferdən götür»** düyməsini bas — şəkil tarixçəyə əlavə olunur.
  İstənilən elementə klik → yenidən buferə kopyalanır. Şəkilləri yükləmək də olur (⬇️).
- **📁 Fayllar** — kompüterdən faylı adanın üzərinə sürüşdür (drag & drop), siyahıda saxlanır (max 3MB),
  sonra istənilən tabdan yenidən yükləyə və ya şəkilsə buferə kopyalaya bilirsən.
- **📌 Pin** — adanı açıq saxlayır.

## Quraşdırma

1. Chrome-da `chrome://extensions` aç.
2. Sağ yuxarıda **Developer mode**-u aktiv et.
3. **Load unpacked** → bu `Dinamic` qovluğunu seç.
4. İstənilən saytı aç (və ya mövcud tabları yenilə) — yuxarıda ada görünəcək.

## Qeydlər

- Bufer və fayl tarixçəsi `chrome.storage.local`-da saxlanır — bütün tablarda eynidir.
- «Buferdən götür» ilk dəfə basılanda Chrome clipboard icazəsi soruşa bilər.
- `chrome://`, Web Store və PDF səhifələrində content script işləmir — ada orada görünmür.
