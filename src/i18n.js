// Traduzioni: italiano, francese, inglese.
// La lingua si sceglie dalle preferenze del telefono/browser; se nessuna è disponibile, inglese.

const DICT = {
  it: {
    'attr.dividers': 'Divisori tra i posti',
    'state.rotta': 'Segnalata come danneggiata', 'state.rimossa': 'Non risulta più presente',
    'act.repaired': 'È stata riparata', 'act.back': 'C’è di nuovo', 'act.backDamaged': 'C’è di nuovo, ma danneggiata',
    'status.merged': 'Ora in OpenStreetMap',
    'attr.sourceReport': 'Segnalazione verificata',
    'photo.frameHint': 'Inquadra solo la panchina dentro la cornice: evita persone e targhe.',
    'photo.checkHint': 'Controlla la foto e sfoca con il dito targhe o persone ancora visibili.',
    'blur.searching': 'Cerco volti da sfocare…', 'blur.found': 'Volti sfocati automaticamente: {n}.',
    'blur.none': 'Nessun volto trovato.', 'blur.unavailable': 'Sfocatura automatica non disponibile.',
    'blur.brush': 'Sfoca con il dito', 'blur.brushOn': 'Passa il dito su targhe, persone o scritte da nascondere.',
    'blur.undo': 'Annulla',
    'panel.approveDel': 'Approva e cancella foto', 'panel.delPhoto': 'Cancella foto', 'photo.deleted': 'Foto cancellata',
    'photo.delDone': 'Foto cancellata', 'mod.fail': 'Operazione non riuscita',
    'app.title': 'Sosta · Panchine', 'app.subtitle': 'Panchine pubbliche',
    'tab.map': 'Mappa', 'tab.reports': 'Segnalazioni', 'city.label': 'Città', 'view.label': 'Vista',
    'zoom.hint': 'Avvicinati per vedere le panchine',
    'btn.nearest': 'Più vicina', 'btn.searching': 'Cerco…', 'btn.report': 'Segnala', 'btn.reportLong': 'una panchina',
    'place.title': 'Centra il segnaposto sulla panchina', 'place.ok': 'Conferma posizione', 'place.cancel': 'Annulla',
    'place.msg': 'GPS ±{acc} m · segnaposto a {d} m:', 'place.good': 'ok', 'place.far': 'troppo lontano (max {max} m)',
    'me.here': 'Sei qui', 'locate': 'Centra su di me', 'close': 'Chiudi',
    'type.nuova': 'Nuova panchina', 'type.conferma': 'Panchina confermata', 'type.rotta': 'Danneggiata', 'type.rimossa': 'Non c’è più',
    'status.verifica': 'In verifica', 'status.verificata': 'Verificata', 'status.scartata': 'Scartata',
    'time.now': 'adesso', 'time.min': '{n} min fa', 'time.h': '{n} h fa',
    'panel.mod': 'Moderazione', 'panel.mine': 'Le tue segnalazioni',
    'panel.modHint': 'Controlla foto e posizione: solo le segnalazioni approvate diventano visibili a tutti.',
    'panel.hint': 'Ogni segnalazione viene controllata prima di comparire sulla mappa di tutti.',
    'panel.toReview': 'Da verificare', 'panel.verified': 'Verificate',
    'panel.meta': '{when} · GPS ±{acc} m · scarto {gap} m',
    'panel.show': 'Mostra', 'panel.approve': 'Approva', 'panel.reject': 'Scarta', 'panel.empty': 'Nessuna segnalazione per ora.',
    'login.q': 'Sei un moderatore? Accedi', 'login.ph': 'la tua email', 'login.send': 'Invia link',
    'login.sent': 'Controlla la posta: ti abbiamo mandato un link', 'login.as': 'Accesso come {email}',
    'login.modTag': '(moderatore)', 'logout': 'Esci', 'credits': 'Dati delle panchine ©',
    'photo.alt': 'Foto della segnalazione',
    'bench.title': 'Panchina', 'bench.nearest': 'La panchina più vicina', 'bench.dist': '{d} · circa {min} min a piedi',
    'attr.backrest': 'Schienale', 'attr.seats': 'Posti', 'attr.material': 'Materiale', 'attr.covered': 'Coperta',
    'attr.shade': 'All’ombra', 'attr.source': 'Fonte',
    'val.yes': 'sì', 'val.no': 'no', 'val.partial': 'in parte',
    'mat.wood': 'legno', 'mat.metal': 'metallo', 'mat.stone': 'pietra', 'mat.concrete': 'cemento', 'mat.plastic': 'plastica', 'mat.other': 'altro',
    'nav.go': 'Portami qui',
    'act.damaged': 'È danneggiata', 'act.gone': 'Non c’è più', 'act.still': 'C’è ancora',
    'near.none': 'Nessuna panchina entro {km} km da te', 'near.fail': 'Ricerca non riuscita',
    'auth.fail': 'Accesso non riuscito: ricarica la pagina',
    'step': 'Passo {i} di {n}',
    'photo.titleBench': 'Fotografa la panchina', 'photo.titleNew': 'Scatta una foto alla panchina', 'photo.taken': 'Foto scattata',
    'gps.searching': 'Cerco la tua posizione…', 'gps.found': 'Posizione trovata, precisione ±{acc} m',
    'btn.shoot': 'Scatta', 'btn.next': 'Avanti', 'btn.retake': 'Rifai', 'btn.waitGps': 'Attendo il GPS…', 'btn.retry': 'Riprova',
    'gps.unavailTitle': 'Posizione non disponibile',
    'far.title': 'Sei troppo lontano', 'far.body': 'Sei a circa {d} m dalla panchina. Avvicinati e riprova.',
    'dup.step': 'Controllo doppioni', 'dup.title': 'C’è già una panchina a {d} m. È questa?',
    'dup.yes': 'Sì, è questa', 'dup.no': 'No, è un’altra',
    'det.confirm': 'La panchina c’è ancora: la tua foto ne conferma presenza e stato.',
    'det.damaged': 'Cosa non va?', 'det.gone': 'Cosa c’è ora al suo posto?',
    'note.label': 'Nota (facoltativa)', 'note.phDamaged': 'Es. doghe spezzate, manca un bracciolo', 'note.ph': 'Es. vicino alla fontana',
    'btn.send': 'Invia segnalazione', 'btn.sending': 'Invio…',
    'sent': 'Segnalazione inviata: ora è in verifica', 'send.fail': 'Invio non riuscito',
    'setup.title': 'Manca la configurazione',
    'setup.body': 'Imposta le variabili VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (nel file .env o su Vercel) e ripubblica.',
    'err.noGeo': 'Questo dispositivo non ha il GPS',
    'err.noFix': 'Posizione non disponibile: controlla che la localizzazione sia attiva',
    'err.weakGps': 'Segnale GPS troppo debole (±{acc} m). Spostati all’aperto e riprova.',
    'err.geoDenied': 'Serve il permesso di usare la posizione',
    'err.noCamApi': 'Il browser non permette di usare la fotocamera',
    'err.camDenied': 'Serve il permesso di usare la fotocamera',
    'db.gps': 'Segnale GPS troppo impreciso', 'db.far': 'Segnaposto troppo lontano dalla tua posizione',
    'db.limit': 'Hai raggiunto il limite di 20 segnalazioni al giorno', 'db.auth': 'Accesso richiesto: ricarica la pagina',
    'db.photo': 'Foto non valida', 'db.mod': 'Solo i moderatori possono farlo',
  },
  fr: {
    'attr.dividers': 'Séparateurs entre les places',
    'state.rotta': 'Signalé comme endommagé', 'state.rimossa': 'N’est plus présent',
    'act.repaired': 'Il a été réparé', 'act.back': 'Il est de retour', 'act.backDamaged': 'De retour, mais endommagé',
    'status.merged': 'Désormais dans OpenStreetMap',
    'attr.sourceReport': 'Signalement vérifié',
    'photo.frameHint': 'Cadrez seulement le banc dans le cadre : évitez les personnes et les plaques.',
    'photo.checkHint': 'Vérifiez la photo et floutez du doigt les plaques ou personnes encore visibles.',
    'blur.searching': 'Recherche de visages à flouter…', 'blur.found': 'Visages floutés automatiquement : {n}.',
    'blur.none': 'Aucun visage détecté.', 'blur.unavailable': 'Floutage automatique indisponible.',
    'blur.brush': 'Flouter du doigt', 'blur.brushOn': 'Passez le doigt sur les plaques, personnes ou textes à masquer.',
    'blur.undo': 'Annuler',
    'panel.approveDel': 'Approuver et supprimer la photo', 'panel.delPhoto': 'Supprimer la photo', 'photo.deleted': 'Photo supprimée',
    'photo.delDone': 'Photo supprimée', 'mod.fail': 'L’opération a échoué',
    'app.title': 'Sosta · Bancs', 'app.subtitle': 'Bancs publics',
    'tab.map': 'Carte', 'tab.reports': 'Signalements', 'city.label': 'Ville', 'view.label': 'Vue',
    'zoom.hint': 'Zoomez pour voir les bancs',
    'btn.nearest': 'Le plus proche', 'btn.searching': 'Recherche…', 'btn.report': 'Signaler', 'btn.reportLong': 'un banc',
    'place.title': 'Placez le repère sur le banc', 'place.ok': 'Confirmer la position', 'place.cancel': 'Annuler',
    'place.msg': 'GPS ±{acc} m · repère à {d} m :', 'place.good': 'ok', 'place.far': 'trop loin (max {max} m)',
    'me.here': 'Vous êtes ici', 'locate': 'Me localiser', 'close': 'Fermer',
    'type.nuova': 'Nouveau banc', 'type.conferma': 'Banc confirmé', 'type.rotta': 'Endommagé', 'type.rimossa': 'N’existe plus',
    'status.verifica': 'En attente', 'status.verificata': 'Vérifié', 'status.scartata': 'Rejeté',
    'time.now': 'à l’instant', 'time.min': 'il y a {n} min', 'time.h': 'il y a {n} h',
    'panel.mod': 'Modération', 'panel.mine': 'Vos signalements',
    'panel.modHint': 'Vérifiez photo et position : seuls les signalements approuvés deviennent visibles par tous.',
    'panel.hint': 'Chaque signalement est vérifié avant d’apparaître sur la carte de tous.',
    'panel.toReview': 'À vérifier', 'panel.verified': 'Vérifiés',
    'panel.meta': '{when} · GPS ±{acc} m · écart {gap} m',
    'panel.show': 'Afficher', 'panel.approve': 'Approuver', 'panel.reject': 'Rejeter', 'panel.empty': 'Aucun signalement pour l’instant.',
    'login.q': 'Vous êtes modérateur ? Connectez-vous', 'login.ph': 'votre e-mail', 'login.send': 'Envoyer le lien',
    'login.sent': 'Consultez vos e-mails : nous vous avons envoyé un lien', 'login.as': 'Connecté en tant que {email}',
    'login.modTag': '(modérateur)', 'logout': 'Se déconnecter', 'credits': 'Données des bancs ©',
    'photo.alt': 'Photo du signalement',
    'bench.title': 'Banc', 'bench.nearest': 'Le banc le plus proche', 'bench.dist': '{d} · environ {min} min à pied',
    'attr.backrest': 'Dossier', 'attr.seats': 'Places', 'attr.material': 'Matériau', 'attr.covered': 'Couvert',
    'attr.shade': 'À l’ombre', 'attr.source': 'Source',
    'val.yes': 'oui', 'val.no': 'non', 'val.partial': 'en partie',
    'mat.wood': 'bois', 'mat.metal': 'métal', 'mat.stone': 'pierre', 'mat.concrete': 'béton', 'mat.plastic': 'plastique', 'mat.other': 'autre',
    'nav.go': 'Y aller',
    'act.damaged': 'Il est endommagé', 'act.gone': 'Il n’existe plus', 'act.still': 'Il est toujours là',
    'near.none': 'Aucun banc à moins de {km} km', 'near.fail': 'La recherche a échoué',
    'auth.fail': 'Connexion impossible : rechargez la page',
    'step': 'Étape {i} sur {n}',
    'photo.titleBench': 'Photographiez le banc', 'photo.titleNew': 'Prenez le banc en photo', 'photo.taken': 'Photo prise',
    'gps.searching': 'Recherche de votre position…', 'gps.found': 'Position trouvée, précision ±{acc} m',
    'btn.shoot': 'Prendre la photo', 'btn.next': 'Suivant', 'btn.retake': 'Reprendre', 'btn.waitGps': 'En attente du GPS…', 'btn.retry': 'Réessayer',
    'gps.unavailTitle': 'Position indisponible',
    'far.title': 'Vous êtes trop loin', 'far.body': 'Vous êtes à environ {d} m du banc. Approchez-vous et réessayez.',
    'dup.step': 'Vérification des doublons', 'dup.title': 'Il y a déjà un banc à {d} m. Est-ce celui-ci ?',
    'dup.yes': 'Oui, c’est celui-ci', 'dup.no': 'Non, c’en est un autre',
    'det.confirm': 'Le banc est toujours là : votre photo confirme sa présence et son état.',
    'det.damaged': 'Quel est le problème ?', 'det.gone': 'Qu’y a-t-il à sa place ?',
    'note.label': 'Note (facultative)', 'note.phDamaged': 'Ex. lattes cassées, accoudoir manquant', 'note.ph': 'Ex. près de la fontaine',
    'btn.send': 'Envoyer le signalement', 'btn.sending': 'Envoi…',
    'sent': 'Signalement envoyé : il est en cours de vérification', 'send.fail': 'L’envoi a échoué',
    'setup.title': 'Configuration manquante',
    'setup.body': 'Définissez les variables VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY (fichier .env ou Vercel) puis republiez.',
    'err.noGeo': 'Cet appareil n’a pas de GPS',
    'err.noFix': 'Position indisponible : vérifiez que la localisation est activée',
    'err.weakGps': 'Signal GPS trop faible (±{acc} m). Mettez-vous à découvert et réessayez.',
    'err.geoDenied': 'L’autorisation de localisation est nécessaire',
    'err.noCamApi': 'Ce navigateur ne permet pas d’utiliser l’appareil photo',
    'err.camDenied': 'L’autorisation d’utiliser l’appareil photo est nécessaire',
    'db.gps': 'Signal GPS trop imprécis', 'db.far': 'Repère trop loin de votre position',
    'db.limit': 'Vous avez atteint la limite de 20 signalements par jour', 'db.auth': 'Connexion requise : rechargez la page',
    'db.photo': 'Photo non valide', 'db.mod': 'Réservé aux modérateurs',
  },
  en: {
    'attr.dividers': 'Dividers between seats',
    'state.rotta': 'Reported as damaged', 'state.rimossa': 'No longer there',
    'act.repaired': 'It’s been repaired', 'act.back': 'It’s back', 'act.backDamaged': 'Back, but damaged',
    'status.merged': 'Now in OpenStreetMap',
    'attr.sourceReport': 'Verified report',
    'photo.frameHint': 'Frame only the bench inside the box: avoid people and number plates.',
    'photo.checkHint': 'Check the photo and blur any plates or people still visible with your finger.',
    'blur.searching': 'Looking for faces to blur…', 'blur.found': 'Faces blurred automatically: {n}.',
    'blur.none': 'No faces found.', 'blur.unavailable': 'Automatic blurring unavailable.',
    'blur.brush': 'Blur with finger', 'blur.brushOn': 'Run your finger over plates, people or text to hide.',
    'blur.undo': 'Undo',
    'panel.approveDel': 'Approve and delete photo', 'panel.delPhoto': 'Delete photo', 'photo.deleted': 'Photo deleted',
    'photo.delDone': 'Photo deleted', 'mod.fail': 'Action failed',
    'app.title': 'Sosta · Benches', 'app.subtitle': 'Public benches',
    'tab.map': 'Map', 'tab.reports': 'Reports', 'city.label': 'City', 'view.label': 'View',
    'zoom.hint': 'Zoom in to see the benches',
    'btn.nearest': 'Nearest', 'btn.searching': 'Searching…', 'btn.report': 'Report', 'btn.reportLong': 'a bench',
    'place.title': 'Put the pin on the bench', 'place.ok': 'Confirm location', 'place.cancel': 'Cancel',
    'place.msg': 'GPS ±{acc} m · pin {d} m away:', 'place.good': 'ok', 'place.far': 'too far (max {max} m)',
    'me.here': 'You are here', 'locate': 'Show my location', 'close': 'Close',
    'type.nuova': 'New bench', 'type.conferma': 'Bench confirmed', 'type.rotta': 'Damaged', 'type.rimossa': 'No longer there',
    'status.verifica': 'Pending review', 'status.verificata': 'Verified', 'status.scartata': 'Rejected',
    'time.now': 'just now', 'time.min': '{n} min ago', 'time.h': '{n} h ago',
    'panel.mod': 'Moderation', 'panel.mine': 'Your reports',
    'panel.modHint': 'Check photo and location: only approved reports become visible to everyone.',
    'panel.hint': 'Every report is checked before it appears on the public map.',
    'panel.toReview': 'To review', 'panel.verified': 'Verified',
    'panel.meta': '{when} · GPS ±{acc} m · offset {gap} m',
    'panel.show': 'Show', 'panel.approve': 'Approve', 'panel.reject': 'Reject', 'panel.empty': 'No reports yet.',
    'login.q': 'Are you a moderator? Sign in', 'login.ph': 'your email', 'login.send': 'Send link',
    'login.sent': 'Check your inbox: we sent you a link', 'login.as': 'Signed in as {email}',
    'login.modTag': '(moderator)', 'logout': 'Sign out', 'credits': 'Bench data ©',
    'photo.alt': 'Report photo',
    'bench.title': 'Bench', 'bench.nearest': 'The nearest bench', 'bench.dist': '{d} · about {min} min walk',
    'attr.backrest': 'Backrest', 'attr.seats': 'Seats', 'attr.material': 'Material', 'attr.covered': 'Covered',
    'attr.shade': 'In the shade', 'attr.source': 'Source',
    'val.yes': 'yes', 'val.no': 'no', 'val.partial': 'partly',
    'mat.wood': 'wood', 'mat.metal': 'metal', 'mat.stone': 'stone', 'mat.concrete': 'concrete', 'mat.plastic': 'plastic', 'mat.other': 'other',
    'nav.go': 'Take me there',
    'act.damaged': 'It’s damaged', 'act.gone': 'It’s gone', 'act.still': 'It’s still here',
    'near.none': 'No bench within {km} km of you', 'near.fail': 'Search failed',
    'auth.fail': 'Sign-in failed: reload the page',
    'step': 'Step {i} of {n}',
    'photo.titleBench': 'Photograph the bench', 'photo.titleNew': 'Take a photo of the bench', 'photo.taken': 'Photo taken',
    'gps.searching': 'Finding your location…', 'gps.found': 'Location found, accuracy ±{acc} m',
    'btn.shoot': 'Take photo', 'btn.next': 'Next', 'btn.retake': 'Retake', 'btn.waitGps': 'Waiting for GPS…', 'btn.retry': 'Try again',
    'gps.unavailTitle': 'Location unavailable',
    'far.title': 'You’re too far away', 'far.body': 'You’re about {d} m from the bench. Get closer and try again.',
    'dup.step': 'Duplicate check', 'dup.title': 'There’s already a bench {d} m away. Is it this one?',
    'dup.yes': 'Yes, this one', 'dup.no': 'No, it’s another one',
    'det.confirm': 'The bench is still there: your photo confirms it exists and shows its condition.',
    'det.damaged': 'What’s wrong?', 'det.gone': 'What’s there now?',
    'note.label': 'Note (optional)', 'note.phDamaged': 'E.g. broken slats, missing armrest', 'note.ph': 'E.g. next to the fountain',
    'btn.send': 'Send report', 'btn.sending': 'Sending…',
    'sent': 'Report sent: it’s now under review', 'send.fail': 'Sending failed',
    'setup.title': 'Configuration missing',
    'setup.body': 'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (in .env or on Vercel) and redeploy.',
    'err.noGeo': 'This device has no GPS',
    'err.noFix': 'Location unavailable: check that location services are on',
    'err.weakGps': 'GPS signal too weak (±{acc} m). Move outdoors and try again.',
    'err.geoDenied': 'Location permission is required',
    'err.noCamApi': 'This browser can’t use the camera',
    'err.camDenied': 'Camera permission is required',
    'db.gps': 'GPS signal too inaccurate', 'db.far': 'Pin too far from your location',
    'db.limit': 'You’ve reached the limit of 20 reports per day', 'db.auth': 'Sign-in required: reload the page',
    'db.photo': 'Invalid photo', 'db.mod': 'Moderators only',
  },
};

export const SUPPORTED = Object.keys(DICT);

function detect() {
  const prefs = navigator.languages?.length ? navigator.languages : [navigator.language || 'en'];
  for (const p of prefs) {
    const base = String(p).toLowerCase().split('-')[0];
    if (DICT[base]) return base;
  }
  return 'en';
}

export const lang = detect();
const LOCALES = { it: 'it-IT', fr: 'fr-FR', en: 'en-GB' };
export const locale = LOCALES[lang];

export function t(key, vars = {}) {
  const s = DICT[lang][key] ?? DICT.en[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
}

// Testi fissi dell'HTML: data-i18n (testo), data-i18n-aria (aria-label), data-i18n-ph (placeholder)
export function applyStatic(root = document) {
  document.documentElement.lang = lang;
  document.title = t('app.title');
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
  for (const el of root.querySelectorAll('[data-i18n-ph]')) el.setAttribute('placeholder', t(el.dataset.i18nPh));
}

// Valori degli attributi (codici OSM o vecchi valori italiani) → testo nella lingua dell'utente
const VALUE_KEYS = {
  yes: 'val.yes', 'sì': 'val.yes', no: 'val.no', partial: 'val.partial', 'in parte': 'val.partial',
  wood: 'mat.wood', legno: 'mat.wood', metal: 'mat.metal', metallo: 'mat.metal',
  stone: 'mat.stone', pietra: 'mat.stone', concrete: 'mat.concrete', cemento: 'mat.concrete',
  plastic: 'mat.plastic', plastica: 'mat.plastic', other: 'mat.other', altro: 'mat.other',
};
export const tv = v => (v == null ? v : VALUE_KEYS[String(v).toLowerCase()] ? t(VALUE_KEYS[String(v).toLowerCase()]) : String(v));

// Errori: chiavi interne (es. "err.noFix") o messaggi del database in italiano
const DB_ERRORS = [
  [/GPS troppo impreciso/, 'db.gps'], [/troppo lontano/, 'db.far'], [/limite di 20/, 'db.limit'],
  [/Accesso richiesto/, 'db.auth'], [/Foto non valida/, 'db.photo'], [/Solo i moderatori|Si può modificare/, 'db.mod'],
];
export function errText(e, fallbackKey) {
  const msg = e?.message || '';
  if (DICT.en[msg]) return t(msg, e.vars || {});
  for (const [re, key] of DB_ERRORS) if (re.test(msg)) return t(key);
  return msg || t(fallbackKey);
}

export const fmtNumber = (n, digits = 0) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(n);
export const fmtDate = d => new Date(d).toLocaleDateString(locale);
