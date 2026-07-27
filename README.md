# Splitka 🛶

Mobilní webová aplikace na rozpočítávání útrat z akcí (dovolená, voda, chata…) ve stylu Settle Up:

- **Akce → lidé → útraty → vyrovnání.** Bilance se počítá automaticky, vyrovnání navrhne minimum převodů.
- **Sken účtenek přes Mistral OCR** – z fotky se vytáhnou položky, celková částka, obchod i měna. Položky pak jen naklikáš lidem („kdo co měl v košíku“).
- **Rozdělení**: rovným dílem / procenta / podíly / přesné částky / po položkách účtenky.
- **Měna u každé útraty a účtenky** (CZK, EUR, USD, GBP, PLN, HUF, CHF) – rakouská účtenka v EUR se přepočítá
  kurzem na hlavní měnu akce; kurz se předvyplní a jde přepsat. Hlavní měna akce slouží jen pro bilanci a QR
  vyrovnání a po zapsání první útraty se zamkne (jinak by starší kurzy tiše přestaly platit).
- **QR platby** – každý člen si může vyplnit číslo účtu (české i IBAN) a vyrovnávací převody se zobrazí jako QR Platba (standard SPD), kterou dlužník naskenuje v bankovní aplikaci.
- **Kurzy podle ČNB** – kurz cizí měny se předvyplní podle denního lístku ČNB k datu útraty
  (volitelně s procentní přirážkou za směnu z nastavení); vždy jde ručně přepsat. Offline se použije
  záložní kurzovník.
- **Statistiky** – v akci (kdo kolik zaplatil vs. spotřeboval, rozpad podle kategorií, útraty po dnech)
  i napříč všemi akcemi (roky, nejdražší akce, moje otevřené bilance). Grafy jsou inline SVG, každá
  hodnota je dostupná i v tabulce.
- **Adresář lidí** – jméno, účet a poznámka se uloží jednou; do další akce člověka přidáš jedním
  ťuknutím. Údaje se do akcí kopírují, změna v adresáři starou akci nepřepíše (jen na vyžádání).
- **„Tohle jsem já“** – kamarád otevře odkaz, jednou ťukne na svoje jméno a telefon si ho pamatuje;
  jeho převody pak vidí nahoře a je předvyplněný jako plátce.
- **Nastavení** – kdo jsem já, výchozí měna, přirážka ke kurzu, záložní kurzovník, informace o akci
  (místo, termín, poznámka, archiv), export/import zálohy, úklid nepoužitých fotek, smazání dat.
- Funguje jako **PWA** – na mobilu jde „Přidat na plochu“ a chová se jako aplikace.

### Vyrovnání dluhů

Spočítané převody jde **odkliknout jako zaplacené**. U převodu je QR platba, „Poslat do banky“
(systémové sdílení – pošle platební řetězec do bankovní aplikace) a „Už jsem zaplatil(a)“.

- Platba se uloží jako `Settlement` v akci: posune bilanci, ale **nepočítá se do útrat**
  ani do statistik kategorií – přesun peněz mezi kamarády není výdaj.
- Částku jde snížit → částečná platba, zbytek zůstane ve vyrovnání.
- Každá platba jde vzít zpět, dluh se zase objeví.

Přímé napojení na banku (PSD2) tu záměrně není: vyžadovalo by registraci a certifikáty
u každé banky zvlášť, což pro appku pro partu kamarádů nedává smysl.

### Refundace

Ve formuláři útraty je přepínač **Útrata / Refundace**. Refundace je záporná částka
(vratná záloha za loď, reklamace, vrácené zboží) a rozpočítá se stejně jako útrata, jen opačně.
Snižuje celkovou utracenou částku.

### Komentáře a hledání

Pod každou útratou je diskuze – historie změn říká *co* se změnilo, komentář *proč*.
Komentáře přežijí úpravu útraty. V seznamu útrat (od šesti výš) je hledání bez ohledu na
diakritiku plus filtr podle kategorie a osoby.

### Profilová fotka

Každý si může nastavit vlastní fotku – v akci u člena, nebo v adresáři u osoby (tam se
propíše i do akcí). Bez fotky se kreslí generovaný pastelový obličej odvozený z id, takže je
stabilní a pro každého jiný.

- Fotka se ořízne na čtverec a zmenší na 256 px **ještě v telefonu**, posílá se pár desítek kB.
- Ukládá se do `data/uploads/` jako účtenky, ale **úklid osiřelých fotek je nesmaže** –
  profilovky nejsou účtenky.
- Jméno souboru projde stejnou kontrolou jako účtenka, takže `../` se nikam nedostane.

### Historie změn

Každá změna útraty, člena nebo akce se zapisuje do `data/activity.json` – kdo, kdy, co a
**čím se to lišilo od původního stavu** (částka, plátce, účastníci, rozdělení, kurz, poznámka).
Otevřeš ji přes Nastavení → Poslední aktivita, nebo u konkrétní akce tužkou → Historie změn.

- Uložení, které nic nezměnilo, se do historie nepíše – jen by ji zaplevelilo.
- Drží se posledních 500 záznamů; smazáním akce zmizí i její historie.
- Žurnál leží mimo `data.json`, jinak by rostl každou odpovědí `/api/state`.
- Kamarád vidí jen dění ve svých akcích; záznamy bez akce jsou pro majitele.

## Vzhled

Vlastní vizuální systém, žádný UI framework. Vrstvení místo plochých ploch: jedna škála elevace
(`--e1`…`--e4`) plus světelná hrana na horním okraji, matné sklo (`backdrop-filter`) na hlavičce
a spodní liště, rozostřená aurora a jemné zrno v pozadí. Ikony jsou vlastní SVG na mřížce 24×24
(`src/icons.tsx`), prázdné stavy mají ilustrace s gradienty (`src/illustrations.tsx`).
Motiv jde přepnout v Nastavení (světlý / tmavý / podle systému), ukládá se do telefonu.

Ověřené hranice, které nejde měnit bez přeměření:

- Povrch karty je **plochý** (`#ffffff` / `#141d26`) – proti němu je validovaná paleta grafů.
  Gradient na `.card` by validaci zneplatnil.
- Hero gradient používá jen zastávky s kontrastem ≥ 5,4:1 vůči bílému textu.
- Avatar je generovaný pastelový obličej (`src/avatar.tsx`) nebo nahraná fotka – uvnitř není
  žádný text, takže na jeho barvy neplatí kontrastní požadavky. Odznak „TY“ má vlastní tokeny
  `--badge-bg` / `--badge-ink`, protože `--accent` má na bílý text ve světlém režimu jen 3,7:1.
- `prefers-reduced-motion` vypíná všechny animace.

## Spuštění

```bash
npm install
npm run build        # postaví frontend do dist/
npm start            # spustí server na http://localhost:3001
```

Na telefonu pak otevři `http://<IP-počítače>:3001` (stejná Wi‑Fi), nebo aplikaci nasaď na server/VPS.

### Mistral OCR (čtení účtenek)

1. Zkopíruj `.env.example` do `.env`.
2. Na https://console.mistral.ai/api-keys si vytvoř API klíč a vlož ho do `MISTRAL_API_KEY`.
3. Restartuj server. Bez klíče vše ostatní funguje, jen je skenování vypnuté.

### Heslo (volitelné)

Když v `.env` nastavíš `APP_PASSWORD`, aplikace bude při otevření chtít heslo – doporučeno,
pokud ji vystavíš na internet.

### Účty kamarádů

Každý člověk z adresáře může dostat vlastní přístup, aniž by si cokoli zakládal:

1. Nastavení → Adresář lidí → u osoby ťukni na QR ikonu → **Vytvoř pozvánku**.
2. Kamarád naskenuje QR (nebo otevře odkaz) a ťukne na „Ano, to jsem já“.
3. Telefon si ho zapamatuje. Žádný e-mail, žádné heslo, žádná registrace.

Jak to funguje a proč je to bezpečné:

- Pozvánka je **jednorázová**, platí 14 dní a token je ve **fragmentu URL** – nedostane se
  tak do logů serveru ani do hlavičky Referer.
- Vykoupením se vymění za dlouhodobou relaci zařízení (cookie `HttpOnly`, 180 dní), takže
  restart serveru nikoho neodhlásí.
- V úložišti jsou jen **otisky** tokenů (SHA-256), nikdy ne tokeny samotné. Ověřuje se
  `crypto.timingSafeEqual`.
- Autentizace žije v odděleném `data/auth.json`, **ne** v `data.json`. Kdyby byla ve stavu,
  odtekla by přes `GET /api/state` (klient si tahá celý stav) i do zálohy z `/api/export`,
  a podvržený import by dovolil vyrobit si cizí relaci.
- **Majitel** (zná `APP_PASSWORD`) smí všechno. **Kamarád** vidí jen akce, ve kterých je členem,
  a nesmí měnit nastavení, adresář, kurzy, zálohy ani mazat akce – na to dostane 403.
- Zrušení přístupu: nová pozvánka zneplatní starou; smazání osoby z adresáře zruší i její
  přihlášení; „odhlásit všechna zařízení“ je nouzová brzda.

## Vývoj

```bash
npm run dev:server   # backend s automatickým restartem (port 3001)
npm run dev          # vite dev server s proxy (port 5173)
npm test             # unit testy (dělení částek, IBAN, QR, kurzy)
```

## Technika

- **Frontend**: React + Vite + TypeScript, bez UI frameworku, mobil-first, světlý i tmavý režim.
- **Backend**: Node.js + Express, data v `data/data.json` (atomické zápisy), fotky účtenek v `data/uploads/`.
- **OCR**: `POST /v1/ocr` (model `mistral-ocr-latest`) s `document_annotation_format` – strukturovaný JSON
  přímo z OCR; fallback přes chat model, když anotace nedorazí.
- **Peníze**: všechny částky v haléřích/centech (celá čísla), dělení metodou největšího zbytku,
  součty vždy přesně sedí. Vyrovnání = hladový algoritmus (největší dlužník → největší věřitel).
- **QR Platba**: český standard SPD (`SPD*1.0*ACC:…*AM:…*CC:…*MSG:…`), převod českého čísla účtu
  na IBAN včetně kontrolních součtů (mod 11, mod 97).

## Datový model (zkráceně)

```
Event { name, emoji, currency (hlavní měna), members[], expenses[] }
Member { name, bankAccount?, color }
Expense { title, category, amount (haléře), currency?, rate?, payerId, date,
          splitType: equal|percent|weights|exact|items,
          participants[], splitValues?, items[]?, receiptImage?, note? }
```

Bilance a QR vyrovnání jsou vždy v hlavní měně akce; útraty v cizí měně se přepočítávají kurzem
uloženým u útraty. Podíly se počítají v měně útraty a teprve pak se převedou, takže jejich součet
vždy přesně odpovídá přepočtené celkové částce.

## Poznámky k provozu

- Data jsou v `data/data.json`, zapisují se atomicky (temp + rename) a synchronně – odpověď „uloženo“
  vždy znamená, že to je na disku. Adresář `data/` je v `.gitignore`.
- Když nastavíš `APP_PASSWORD`, kontrola přihlášení běží **před** parsováním těla požadavku a cookie
  dostane `Secure` jen na HTTPS (na holém http v LAN by ji prohlížeč zahodil).

## Licence

[Apache License 2.0](LICENSE) — appku smíš volně používat, upravovat, šířit
i nasadit komerčně. Podmínkou je zachovat informaci o autorství a licenci
(soubory `LICENSE` a `NOTICE`) a u upravených souborů uvést, že jsi je změnil.

Apache 2.0 navíc obsahuje výslovné **patentové ujednání** — přispěvatelé ti udělují
licenci ke svým patentům, které se kódu týkají. To je hlavní rozdíl oproti MIT.

Copyright 2026 Zizlik
