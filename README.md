# Sosta · mappa delle panchine pubbliche

Web app installabile sul telefono che mostra le panchine pubbliche prese da **OpenStreetMap** e permette a chiunque di segnalarle con **foto dal vivo + GPS**, come quando si parcheggia un monopattino Lime. Le segnalazioni passano da una coda di moderazione prima di diventare pubbliche.

- **Frontend**: Vite + MapLibre (tessere OpenFreeMap, gratuite e senza chiave)
- **Backend**: Supabase (Postgres + PostGIS, Storage per le foto, login anonimo e via email)
- **Dati**: import settimanale dall'estratto OSM di Geofabrik con una GitHub Action
- **Hosting**: Vercel (o Netlify)

Tutto si fa **dal browser**: non serve installare nulla sul computer. Costo: zero, con i piani gratuiti.

---

## La guida in 6 passi (circa 30-40 minuti)

### 1. Supabase: crea il database

1. Vai su [supabase.com](https://supabase.com), crea un account e un **New project**. Come regione scegli quella europea più vicina (es. Paris o Frankfurt). Annota la password del database.
2. Quando il progetto è pronto, apri **SQL Editor** → **New query**, incolla tutto il contenuto di `supabase/schema.sql` e premi **Run**. Deve rispondere "Success".
3. Vai su **Authentication → Sign In / Providers**:
   - attiva **Allow anonymous sign-ins** (chi segnala non deve registrarsi);
   - lascia attivo **Email** (serve ai moderatori).
4. Vai su **Project Settings → API Keys** e copia tre cose in un blocco note:
   - **Project URL** (tipo `https://abcd1234.supabase.co`, la trovi anche in Project Settings → Data API);
   - la chiave **pubblica**: `anon` (scheda *Legacy*) oppure `publishable`;
   - la chiave **segreta**: `service_role` (scheda *Legacy*) oppure `secret`. ⚠️ Questa non va mai nel sito né condivisa.

### 1b. Solo se il database esisteva già prima della versione con più città

Nell'**SQL Editor** esegui anche `supabase/002-panchina-vicina.sql` (serve al pulsante *Più vicina*). Chi parte da zero non deve farlo: è già dentro `schema.sql`.

### 2. GitHub: carica il codice

1. Crea un account su [github.com](https://github.com) e un **New repository** (es. `sosta`), privato o pubblico.
2. Nella pagina del repository vuoto clicca **uploading an existing file** e trascina **il contenuto** di questa cartella (non la cartella stessa). Attenzione: la cartella `.github` è nascosta su Mac/Windows. Se non la vedi, mostra i file nascosti (Mac: `Cmd+Shift+.`) prima di trascinare. Poi **Commit changes**.
3. Vai su **Settings → Secrets and variables → Actions → New repository secret** e crea:
   - `SUPABASE_URL` = il Project URL;
   - `SUPABASE_SERVICE_ROLE_KEY` = la chiave segreta.

### 3. Importa le panchine

1. Nel repository vai su **Actions**. Se chiede di abilitare i workflow, conferma.
2. Scegli **Importa panchine da OSM** → **Run workflow**. Lascia vuoto il campo per importare tutte le città e avvia.
3. Dopo 10-15 minuti il pallino diventa verde. In Supabase, **Table Editor → benches** ora contiene le panchine di tutte le città.

Da qui in poi l'import gira da solo ogni settimana: le panchine aggiunte o tolte su OSM si aggiornano.

### 4. Vercel: pubblica il sito

1. Vai su [vercel.com](https://vercel.com), entra con GitHub, **Add New → Project** e importa il repository.
2. Il framework viene riconosciuto come **Vite**. Apri **Environment Variables** e aggiungi:
   - `VITE_SUPABASE_URL` = il Project URL;
   - `VITE_SUPABASE_ANON_KEY` = la chiave **pubblica** (anon/publishable).
3. **Deploy**. Avrai un indirizzo tipo `https://sosta-xyz.vercel.app`.
4. Torna in Supabase → **Authentication → URL Configuration**: in **Site URL** metti l'indirizzo Vercel, e aggiungilo anche in **Redirect URLs**. Serve perché il link di login via email riporti alla tua app.

### 5. Diventa moderatore

1. Apri l'app, vai nella scheda **Segnalazioni** → **Sei un moderatore? Accedi**, inserisci la tua email e apri il link che ricevi.
2. In Supabase → **SQL Editor** esegui (con la tua email):
   ```sql
   insert into public.moderators (user_id)
   select id from auth.users where email = 'tua@email.it';
   ```
3. Ricarica l'app: la scheda diventa **Moderazione**, con i pulsanti Approva / Scarta.

### 6. Provala per strada

Apri l'indirizzo sul telefono, accetta i permessi di **posizione** e **fotocamera**, poi:
- **iPhone**: Safari → Condividi → *Aggiungi a Home*;
- **Android**: Chrome → menu → *Installa app*.

---

## Come funziona la segnalazione

1. **Foto dal vivo**: la fotocamera si apre dentro l'app (`getUserMedia`). Non si possono caricare foto dalla galleria. Si salva solo l'area dentro la cornice di inquadratura, ridotta a max 1280 px e senza dati EXIF.
   - **Privacy**: dopo lo scatto, sul telefono e prima di qualunque invio, i volti vengono sfocati in automatico (MediaPipe Face Detector, caricato da jsDelivr e Google la prima volta) e l'utente può sfocare con il dito targhe, persone e scritte. La sfocatura è una pixelatura a blocchi grandi, non reversibile. Il riconoscimento automatico è pensato per volti vicini o a media distanza: quelli molto piccoli possono sfuggire, per questo restano il pennello e la moderazione.
2. **GPS**: mentre inquadri, l'app legge la posizione ad alta precisione. Oltre ±50 m rifiuta.
3. **Segnaposto**: per una panchina nuova sposti la mappa finché il segnaposto è sulla panchina. Puoi allontanarti dal GPS al massimo di 30 m, o del doppio della precisione se il segnale è più incerto.
4. **Doppioni**: se c'è già una panchina entro 12 m, l'app chiede "È questa?". Se sì, la segnalazione diventa una *conferma*.
5. **Attributi**: schienale, posti, materiale, ombra e una nota facoltativa.
6. **Moderazione**: la segnalazione resta *in verifica*. La vedono solo l'autore e i moderatori finché non viene approvata.

Sulle panchine esistenti si può segnalare anche **"È danneggiata"**, **"Non c'è più"** o **"C'è ancora"**. Per farlo bisogna trovarsi vicino alla panchina.

**I controlli valgono anche lato server.** Il database ripete la verifica della distanza GPS, della precisione e della cartella della foto. Impone anche un limite di 20 segnalazioni al giorno per utente. Chi aggira l'app non può quindi inserire dati falsi.

## Città

Le città sono elencate in **`cities.json`**: oggi Parigi, Roma, Genova e Mantova. Ognuna ha:
- `id`: codice usato nel database (minuscolo, senza spazi);
- `names`: nome mostrato nel menu, in italiano, francese e inglese;
- `center` e `zoom`: punto e zoom su cui si apre la mappa quando si sceglie la città;
- `region`: estratto Geofabrik che la contiene (elenco su download.geofabrik.de);
- `bbox`: riquadro della città, nell'ordine ovest, sud, est, nord (lo ricavi da bboxfinder.com).

**Per aggiungere una città**: aggiungi una riga a `cities.json` (su GitHub: apri il file → matita → modifica → *Commit changes*), poi lancia **Actions → Importa panchine da OSM → Run workflow** scrivendo l'id della città nel campo, oppure lasciandolo vuoto per aggiornarle tutte. Vercel ripubblica l'app da solo e la città compare nel menu.

L'import automatico del lunedì aggiorna tutte le città dell'elenco.

## Funzioni dell'app

- **Lingua**: l'app è in italiano, francese e inglese e usa la prima di queste tre tra le lingue impostate nel telefono o nel browser; altrimenti inglese. Le traduzioni sono in `src/i18n.js`.
- **Posizione all'apertura**: se chi apre l'app si trova in una delle città, la mappa si centra su di lui e mostra il pallino blu "Sei qui", che lo segue mentre si muove. Altrimenti si apre sull'ultima città scelta.

- **Menu città** in alto: porta la mappa sul centro della città scelta, già con le panchine visibili, e la ricorda alla prossima apertura. Se trascini la mappa in un'altra città, il menu si aggiorna da solo.
- **Più vicina**: legge la tua posizione, trova la panchina più vicina entro 3 km, la evidenzia con una linea tratteggiata e mostra distanza e minuti a piedi (stima).
- **Portami qui**: su ogni panchina apre le indicazioni a piedi in Apple Maps (iPhone) o Google Maps (Android e computer).
- **Centra su di me**: pulsante con il mirino nei controlli in alto a destra.
- **Bussola**: nei controlli in alto a destra; se ruoti la mappa con due dita, un tocco la riporta a nord.

## Moderazione e foto

Nella scheda **Moderazione** ogni segnalazione in attesa ha tre pulsanti:
- **Approva e cancella foto**: la segnalazione diventa pubblica e la foto viene eliminata dallo Storage (meno spazio occupato, nessun dato personale conservato);
- **Approva**: la segnalazione diventa pubblica e la foto resta (visibile a tutti);
- **Scarta**: la segnalazione sparisce e la foto viene sempre eliminata.

Sulle segnalazioni già approvate con foto c'è anche **Cancella foto**.
Chi aveva già il database deve eseguire una volta `supabase/003-foto-e-notifiche.sql` nell'SQL Editor.

## Riepilogo giornaliero via email

Ogni mattina la GitHub Action **Riepilogo giornaliero ai moderatori** manda a ciascun moderatore un'email con le segnalazioni arrivate nelle ultime 24 ore (per città e tipo) e il totale da verificare. Se non è arrivato niente, non manda nulla.

Configurazione (una volta):
1. Crea un account gratuito su [resend.com](https://resend.com) (piano free: 100 email al giorno, 3.000 al mese).
2. In Resend → **API Keys** → **Create API Key** (permesso *Sending access*), copia la chiave.
3. Su GitHub → **Settings → Secrets and variables → Actions**:
   - scheda **Secrets** → *New repository secret*: `RESEND_API_KEY` = la chiave;
   - scheda **Variables** → *New repository variable*: `APP_URL` = l'indirizzo dell'app su Vercel.
4. Prova: **Actions → Riepilogo giornaliero ai moderatori → Run workflow**, spuntando *Invia anche se non ci sono nuove segnalazioni*.

**Mittente e destinatari.** Senza un dominio tuo, l'email parte da `onboarding@resend.dev`, l'indirizzo di prova di Resend, che consegna **solo all'email con cui hai creato l'account Resend**: va bene se il moderatore sei tu. Per scrivere anche agli altri moderatori:
1. in Resend → **Domains** aggiungi un dominio tuo (es. `sosta.it`) e inserisci i record DNS che ti indica presso chi gestisce il dominio;
2. su GitHub aggiungi la variabile `MAIL_FROM`, es. `Sosta <notifiche@sosta.it>`.

## Prima di aprirla al pubblico

- [ ] **Informativa privacy (GDPR)**: indica quali dati raccogli (foto, posizione, id anonimo), per quanto li tieni e chi è il titolare.
- [ ] **Persone nelle foto**: la moderazione è il primo filtro. Valuta la sfocatura automatica di volti e targhe prima di pubblicare le foto.
- [ ] **Anti-abuso**: in Supabase → Authentication → Attack Protection attiva il **CAPTCHA** (consigliato con gli accessi anonimi).
- [ ] **Attribuzione OSM**: già presente nell'app ("© OpenStreetMap contributors"), non toglierla.
- [ ] **Restituire i dati a OSM**: le segnalazioni verificate possono tornare su OpenStreetMap. Prima leggi le [Organised Editing Guidelines](https://wiki.openstreetmap.org/wiki/Organised_Editing_Guidelines). La strada più pulita è far modificare gli utenti con il proprio account OSM.

## Limiti dei piani gratuiti

- **Supabase free**: 500 MB di database e 1 GB di foto. Il progetto **va in pausa dopo una settimana senza attività**: si riattiva dalla dashboard, e con l'import settimanale di norma resta attivo.
- **Vercel Hobby**: per progetti personali e non commerciali.
- **Geofabrik e OpenFreeMap**: servizi gratuiti a uso ragionevole. Se l'app cresce, passa a tessere a pagamento (es. MapTiler, cambiando `VITE_MAP_STYLE`).

## Se qualcosa non va

| Problema | Causa probabile |
|---|---|
| "Manca la configurazione" | Le variabili `VITE_…` non sono su Vercel, oppure hai dimenticato di rifare il deploy dopo averle aggiunte |
| "Accesso non riuscito" | Gli accessi anonimi non sono attivi (passo 1.3) |
| Nessuna panchina sulla mappa | L'import non è partito (passo 3) oppure sei troppo lontano: avvicinati fino allo zoom 14 |
| La fotocamera non si apre | Il sito deve essere in **https** (Vercel lo è) e il permesso va concesso; su iPhone usa Safari |
| Il link di login porta a localhost | Manca la **Site URL** (passo 4.4) |
| L'import fallisce con "Nessuna panchina trovata" | Il riquadro (bbox) non cade dentro la regione Geofabrik scelta |

## Provarla sul computer (facoltativo, serve Node 20)

```bash
npm install
cp .env.example .env   # e compila le chiavi
npm run dev
```

## Struttura

```
cities.json                elenco delle città (usato dall'app e dall'import)
index.html                 scheletro della pagina
src/main.js                interfaccia e flusso di segnalazione
src/map.js                 mappa MapLibre e livelli
src/capture.js             fotocamera e GPS
src/privacy.js             sfocatura automatica dei volti e pennello
src/i18n.js                traduzioni (IT, FR, EN)
src/api.js                 chiamate a Supabase
src/styles.css             stile
public/                    icone, manifest e service worker (installabilità)
supabase/schema.sql        tabelle, regole di accesso, controlli antifrode, storage
scripts/import-osm.mjs     caricamento panchine su Supabase
.github/workflows/         import settimanale delle panchine e riepilogo giornaliero
scripts/daily-digest.mjs   email di riepilogo ai moderatori
```
