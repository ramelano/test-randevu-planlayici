# Test Randevu Planlayıcı

Çocuk ve Ergen Psikiyatri Test Randevu Planlama arayüzü.

Uygulama tarayıcıda çalışır, GitHub Pages üzerinde yayınlanır ve randevu doluluklarını anonim slot kayıtları olarak tutar.

## Gizlilik

- PDF okuma tamamen tarayıcıda `pdfjs-dist` ile yapılır.
- Hasta adı, dosya numarası, cinsiyet, hekim adı ve kurum başlıkları bellekte hemen atılır.
- Supabase, `localStorage` ve arayüz önizlemesinde yalnızca anonim slot doluluğu saklanır.

## Geliştirme

```bash
npm ci
npm test
npm run dev
```

Üretim derlemesi:

```bash
npm run build
npm run preview
```

Vite tabanı `/test-randevu-planlayici/` olarak ayarlıdır.

## Giriş

Kullanıcı adı `@` içermiyorsa giriş sırasında `kullaniciadi@trp.local` biçimine çevrilir. Oturum tarayıcıda saklanır.

## Yayın

`main` dalına gelen gönderimler testleri çalıştırır, `dist/` klasörünü üretir ve GitHub Pages'e dağıtır.
