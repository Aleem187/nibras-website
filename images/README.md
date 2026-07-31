# Images

`logo.webp` was decoded from the original inline base64 data URI and is used for
the favicon, header brand, hero beacon, and footer.

## Photos still to add

The 9 photos below are referenced by `index.html` but could not be downloaded in
the build environment (network policy blocked `images.unsplash.com`). Drop a JPG
with the matching filename into this folder from a machine with network access.
Suggested command (run where `images.unsplash.com` is reachable):

```sh
dl() { curl -L -o "images/$1" "https://images.unsplash.com/photo-$2?fit=crop&w=$3&q=80&fm=jpg"; }
dl mosque-dome-minaret-sunset.jpg      1742779620061-6ae5be66d61a 1920
dl mosque-interior-golden-arches.jpg   1769428197774-2dfdffe4a723 1920
dl mosque-arches-marble-reflection.jpg 1784400340561-270c9c240613 1920
dl mosque-stone-corridor.jpg           1763642519763-76d64e046db2 1000
dl mosque-wooden-columns-calligraphy.jpg 1577561426384-62154a1e9457 900
dl quran-open-pages.jpg                1616422840391-fa670d4b2ae7 900
dl quran-closed-wooden-stand.jpg       1542816417-0983c9c9ad53 900
dl islamic-book-gold-cover.jpg         1588344093894-84efcf2720f3 900
dl patterned-textile-blue-white.jpg    1580220810949-e7ddee6a4954 900
```
