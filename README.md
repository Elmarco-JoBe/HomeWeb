This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Aktuální verze HomeWebu

Po přihlášení ikona Raspberry Pi zobrazuje stav příjmu dat: zelená znamená poslední příjem nejvýše před pěti minutami, červená označuje starší data, chybějící údaje nebo chybu načítání. Vedle ikony se zobrazuje počet sekund od posledního příjmu, po pěti minutách `>5m`. Nejde o přímou kontrolu dostupnosti zařízení. Sekce Stav výstupů zobrazuje poslední přijaté hodnoty (zelené ON pro sepnutý a červené OFF pro vypnutý výstup) a čas přijetí, i když Raspberry přestane odesílat. Údaje se obnovují přibližně každých 15 sekund. Ovládání výstupů není dostupné.

Ikona režimu vytápění zatím zobrazuje `---`, protože aktuální režim není známý. Po propojení je připravena zobrazit režimy AUTO, ALL ON, ALL OFF, LOW TEMP a STOVE.

Přehled místností umožňuje přepínání tažením nebo navigačními tečkami. Místnosti se párují podle názvů v Netatmo, shodných s názvy v aplikaci. Údaje se obnovují každých pět minut a chybějící údaje se zobrazují jako `--`.

Ikona grafu u místnosti otevře historii teplot z Netatmo za posledních 24 hodin v půlhodinových intervalech. Chybějící měření se v grafu nepřemosťují. Ikony u teplot topení otevírají dialog s příslušným panelem Grafany za posledních 24 hodin; horní a dolní teplota akumulace mají společný panel. Vložení vyžaduje, aby ho Grafana Cloud pro daný účet umožňovala a aby bylo nastaveno příslušné ověření. Pokud se graf nezobrazí, dialog nabízí přímý odkaz do Grafany, kde může být nutné se přihlásit. Další informace o dostupnosti a zabezpečení jsou v [dokumentaci Grafany](https://grafana.com/blog/how-to-embed-grafana-dashboards-into-web-applications/).

Ikona teploměru u místnosti umožňuje nastavit manuální požadovanou teplotu od 5 do 30 °C po 0,5 °C a čas ukončení nejvýše za 7 dní (výchozí je jedna hodina). Změna se odešle až tlačítkem OK; zrušení nic nezapisuje. Ovládání je dostupné všem přihlášeným uživatelům a vyžaduje oprávnění Netatmo `write_thermostat`. Netatmo potvrzuje přijetí příkazu; změna stavu zařízení se může projevit se zpožděním. Pokud potvrzení selže nebo vyprší čas, před opakováním zkontrolujte stav v Netatmo.

Sekce Místnosti, Topení, Výstupy a Počasí jsou výchozím nastavením sbalené; jejich stav se ukládá jednotlivě pro každého přihlášeného uživatele a platí i na dalších zařízeních. Pro ukládání je nutné v Supabase použít migraci `20261208080000_create_section_preferences.sql`. Sbalené sekce zobrazují stručný přehled hodnot, chybějící údaje jako `--`. Karusel topného systému zobrazuje teploty `TempAcuUpper`, `TempAcuBottom` a `TempSystemDirect`, obnovuje je každých pět minut a uvádí čas měření. Pokud pro dané čidlo nejsou v posledních sedmi dnech žádná data, zobrazí `--`.

Sekce počasí zobrazuje teplotu, vlhkost a rychlost větru z modelových dat [Open-Meteo](https://open-meteo.com/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)); údaje se obnovují každých pět minut. Výchozí lokalitou je Liberec. Pro jinou lokalitu nastavte společně serverové proměnné `WEATHER_LOCATION` (zobrazovaný název), `WEATHER_LATITUDE` a `WEATHER_LONGITUDE` (desetinné souřadnice s tečkou). Tyto souřadnice se při dotazu odesílají službě Open-Meteo. Její bezplatné API je určeno pro nekomerční použití a má omezení počtu dotazů.

### Připojení InfluxDB Cloud

Na serveru nastavte `INFLUX_URL` (HTTPS adresa InfluxDB Cloud), `INFLUX_ORG`, `INFLUX_BUCKET` a `INFLUX_TOKEN`. Pro HomeWeb vytvořte samostatný token pouze s právem číst příslušný bucket; token nevkládejte do zdrojových souborů ani do `NEXT_PUBLIC_*`. Přístup k API je povolen jen přihlášeným uživatelům. Aplikace načítá poslední hodnoty z měření `Heating` nebo ze stejnojmenných měření jednotlivých čidel; název čidla může být v měření, poli nebo hodnotě tagu. Nejednoznačné nebo neplatné údaje jsou považovány za chybu.

### Připojení Netatmo

1. Zaregistrujte pro HomeWeb samostatnou aplikaci v [Netatmo Connect](https://dev.netatmo.com/) a jako redirect URI nastavte `https://<adresa-webu>/api/netatmo/callback` (pro místní vývoj lze použít `http://127.0.0.1:31849/api/netatmo/callback`). Aplikace při propojení požádá o oprávnění `read_thermostat` a `write_thermostat`; zápis je potřeba pro manuální nastavení teplot místností. Stávající aplikaci a tokeny Raspberry Pi neměňte.
2. V Supabase použijte migraci `20261205183000_create_netatmo_credentials.sql`. Tabulka je chráněná RLS a přístupná pouze serverové roli `service_role`.
3. Na serveru nastavte `NETATMO_CLIENT_ID`, `NETATMO_CLIENT_SECRET`, `NETATMO_REDIRECT_URI`, `NETATMO_HOME_ID` (ID domácnosti z Netatmo), `NETATMO_CONNECT_USER_ID` (UUID povoleného uživatele Supabase) a `SUPABASE_SECRET_KEY`, vedle již používané `NEXT_PUBLIC_SUPABASE_URL`. Redirect URI musí přesně odpovídat registrované adrese. Tajné hodnoty neukládejte do repozitáře ani do `NEXT_PUBLIC_*`.
4. Přihlaste se jako povolený uživatel a v panelu teplot zvolte „Připojit Netatmo“. V Netatmo potvrďte přístup. Tokeny se uloží na serveru a automaticky obnovují. Připojený účet slouží všem přihlášeným uživatelům aplikace.

Při zrušení oprávnění nebo ztrátě obnovovacího tokenu je potřeba účet připojit znovu. Migrace se sama nespouští; bez konfigurace zůstávají teploty nedostupné.
Pokud už byl HomeWeb propojen pouze pro čtení, je nutné jej po změně oprávnění znovu autorizovat.

Pro tuto verzi nastavte ve Vercelu `NEXT_PUBLIC_SUPABASE_URL` a `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` pro správný Supabase projekt. Přihlášení používá existující účty Supabase Auth; veřejná registrace má zůstat vypnutá.

### Přijímač stavu Raspberry Pi

Přijímač `POST /api/pi/status` ukládá čtyři stavy zařízení a čas přijetí do tabulky `heating_state`; nic na Raspberry neovládá. V Supabase je před použitím potřeba aplikovat migraci `20261020120000_create_heating_state.sql`. Čtení stavu přes `GET /api/pi/status` vyžaduje přihlášení do HomeWebu.

Na serveru nastavte `HOMEWEB_PI_STATUS_TOKEN` jako náhodný token se 64 hexadecimálními znaky. Stejnou hodnotu nastavte jako proměnnou prostředí procesu na Raspberry; neukládejte ji do zdrojových souborů ani do `NEXT_PUBLIC_*`. Pi odesílá JSON s booleovskými hodnotami `heatPump`, `pumpHeatPump`, `pumpSystem` a `auxHeater` a hlavičkou `Authorization: Bearer <token>`. Server také vyžaduje `NEXT_PUBLIC_SUPABASE_URL` a `SUPABASE_SECRET_KEY`. Změna serverových proměnných ve Vercelu vyžaduje nové nasazení.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
