# Prompt Automator - Chrome Extension

Ekstensi Chrome untuk mengotomatisasi pengiriman prompt dari file Excel ke AI image generator dengan fitur auto-download.

## Fitur Utama

- ✅ Upload file Excel (.xlsx) berisi daftar prompt
- ✅ Ekstrak prompt dari kolom pertama atau kolom "Prompt"
- ✅ Kirim prompt otomatis dengan interval yang dapat diatur
- ✅ Repeat mode untuk mengulangi semua prompt
- ✅ Auto-download gambar hasil generate
- ✅ Kontrol Start/Stop yang mudah
- ✅ Log aktivitas real-time

## Instalasi

1. **Download atau clone repository ini**
2. **Buka Chrome dan navigasi ke `chrome://extensions/`**
3. **Aktifkan "Developer mode" di pojok kanan atas**
4. **Klik "Load unpacked" dan pilih folder ekstensi ini**
5. **Ekstensi "Prompt Automator" akan muncul di toolbar Chrome**

## Cara Penggunaan

### 1. Persiapan File Excel
- Buat file Excel (.xlsx) dengan prompt di kolom pertama
- Atau gunakan header "Prompt" di kolom manapun
- Contoh:
  ```
  Prompt
  A beautiful sunset over mountains
  A cat sitting on a windowsill
  Abstract geometric patterns
  ```

### 2. Menggunakan Ekstensi
1. **Buka website target** (misalnya Canvas-Generate atau AI image generator lainnya)
2. **Klik ikon Prompt Automator** di toolbar Chrome
3. **Upload file Excel** di tab "Prompts"
4. **Atur settings** di tab "Settings":
   - Interval antar prompt (detik)
   - Repeat mode (on/off)
   - Auto-download (on/off)
5. **Klik "Start"** untuk memulai otomasi
6. **Monitor progress** di tab "Logs"

### 3. Settings yang Tersedia

#### Interval Settings
- **Prompt Interval**: Jeda antar pengiriman prompt (1-300 detik)
- **Repeat**: Ulangi semua prompt setelah selesai

#### Auto-Download
- **Enable Auto-Download**: Aktifkan download otomatis gambar yang dihasilkan

## Target Website

Ekstensi ini dirancang untuk bekerja dengan berbagai AI image generator, termasuk:
- Canvas-Generate (https://github.com/0xcid/canvas-generate.git)
- Website dengan input field prompt (textarea/input)
- Platform AI art generator lainnya

## Troubleshooting

### Prompt tidak terkirim
- Pastikan halaman memiliki input field untuk prompt
- Cek console browser untuk error messages
- Pastikan website sudah fully loaded

### Auto-download tidak bekerja
- Pastikan setting auto-download sudah diaktifkan
- Cek permission downloads di Chrome
- Beberapa website mungkin memerlukan waktu lebih lama untuk generate gambar

### File Excel tidak terbaca
- Pastikan format file adalah .xlsx
- Pastikan ada data di kolom pertama atau kolom "Prompt"
- Coba dengan file Excel yang lebih sederhana

## Permissions

Ekstensi ini memerlukan permission berikut:
- **storage**: Menyimpan settings dan prompt
- **alarms**: Mengatur interval pengiriman
- **downloads**: Download gambar otomatis
- **scripting**: Inject script ke halaman web
- **activeTab**: Akses tab aktif
- **host_permissions**: Akses semua website

## Development

### File Structure
```
prompt-automator/
├── manifest.json          # Konfigurasi ekstensi
├── popup.html             # UI popup
├── popup.css              # Styling popup
├── popup.js               # Logic popup
├── service_worker.js      # Background tasks
├── content_script.js      # DOM manipulation
├── xlsx.full.min.js       # Excel processing library
├── icon16.svg             # Icon 16x16
├── icon48.svg             # Icon 48x48
├── icon128.svg            # Icon 128x128
└── README.md              # Dokumentasi
```

### Debug Mode
- Buka Developer Tools di popup (klik kanan > Inspect)
- Check console untuk log messages
- Monitor Network tab untuk request/response
- Gunakan Chrome Extension Developer Tools

## Changelog

### v1.0
- Initial release
- Basic prompt automation
- Excel file support
- Auto-download functionality
- Settings management

## License

MIT License - Feel free to modify and distribute.

## Support

Jika mengalami masalah atau memiliki saran, silakan buat issue di repository ini.