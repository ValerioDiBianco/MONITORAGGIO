// Invia le notifiche della routine agli orari del piano (ora di Roma).
// Lanciato da .github/workflows/notifiche.yml, una volta per fascia: mattina, pomeriggio, sera.
const webpush = require('web-push');
const fs = require('fs');

const FASCE = { mattina: ['08:30', '14:20'], pomeriggio: ['14:20', '20:30'], sera: ['20:30', '23:59'] };
const fascia = process.argv[2];
const START = '2026-12-14', END = '2027-03-07', GAINER_END = '2027-01-08';

function romeNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
    .formatToParts(new Date()).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: (+p.hour % 24) * 60 + +p.minute + +p.second / 60 };
}
const dowOf = d => new Date(d + 'T12:00:00Z').getUTCDay(); // 0 = domenica
const hm = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

function eventi(d) {
  const w = dowOf(d), lavoro = [0, 2, 4, 5, 6].includes(w), gainer = lavoro && d <= GAINER_END;
  const pesceGrasso = [1, 3, 6].includes(w);
  const sess = { 1: 'Upper A', 2: 'Lower A', 3: 'Upper B', 4: 'Lower B', 5: 'Upper C + finisher petto 8×8' }[w];
  const E = [
    ['09:00', "Sveglia: 30' senza telefono", "Riordina la stanza e bevi 500 ml d'acqua"],
    ['09:10', 'Cura personale', 'Denti e filo, detergente e crema, gocce occhi, deodorante'],
    ['09:15', 'Pesata a vuoto', "Dopo il bagno, prima di mangiare. Segnala nell'app"],
    ['09:20', 'Frullato', `Creatina ${gainer ? '2' : '5'} g · D3/K2`],
    ['09:45', '3 priorità del giorno', 'Scritte, non pensate'],
    ['10:00', 'Chiama la famiglia', 'Anche solo 5 minuti'],
    ['13:00', 'Pranzo', pesceGrasso ? "Il menu di oggi è nell'app" : "Il menu è nell'app · Omegor 1 capsula"],
    ['14:30', 'Studio e progetti personali', "Blocchi da 45', telefono in un'altra stanza"],
    ['15:30', "15' all'aperto", 'Luce del giorno e passi'],
    ['16:00', "10' di mobilità", 'Spalle e anche'],
    ['17:00', 'Spuntino', "Il menu di oggi è nell'app"],
    ['17:30', 'Lettura', '20 pagine'],
    ['21:00', gainer ? 'Gainer' : 'Mela + 50 g datteri', gainer ? 'Anabolic Bulk 1 dose (75 g) con acqua' : ''],
    ['23:15', 'Cena', "Il menu è nell'app · oggi 2 frutti e 1 piatto di verdure?"],
    ['23:20', 'Stick IQOS: meno di ieri', 'Contali'],
    ['23:45', 'Diario', '3 righe: cosa è andato bene, cosa migliorare, priorità di domani'],
    ['23:50', 'Lavaggio nasale', 'Soluzione salina'],
  ];
  if (w === 1) E.push(['09:25', 'Misure settimanali', "Vita, petto, braccio, coscia, polpaccio. Segnala nell'app"]);
  if (sess) E.push(['10:30', 'Palestra alle 11: ' + sess, 'Intrafuel prima di iniziare · serie su Hevy']);
  if (w === 6 && d >= '2026-12-19') E.push(['10:30', 'Corsa alle 11', "Il lavoro di oggi è nell'app"]);
  if (w === 0 && d >= '2026-12-20') E.push(['12:00', 'Check-in settimanale', 'Altro > Copia per Claude, poi incollalo a Claude']);
  if (d === '2027-03-01') E.push(['10:15', 'Misure di fine blocco', 'BIA, handgrip e circonferenze entro il 7 marzo']);
  if (d === '2027-03-15') E.push(['10:15', 'Prenota il certificato agonistico', 'Atletica leggera, ECG da sforzo e spirometria']);
  return E;
}
async function main() {
  const subs = JSON.parse(fs.readFileSync(__dirname + '/subscriptions.json', 'utf8'));
  if (!subs.length) { console.log('Nessun iPhone registrato.'); return; }
  webpush.setVapidDetails('https://valeriodibianco.github.io/MONITORAGGIO/', fs.readFileSync(__dirname + '/vapid-public.txt', 'utf8').trim(), process.env.VAPID_PRIVATE);
  const send = async (title, body) => {
    for (const s of subs) {
      try { await webpush.sendNotification(s, JSON.stringify({ title, body }), { TTL: 1800, urgency: 'high' }); console.log('Inviata:', title); }
      catch (e) { console.log('Errore', e.statusCode, e.body || e.message); }
    }
  };
  if (process.argv[2] === 'prova') { await send('Notifiche attive', 'Da ora ti avviso agli orari del piano.'); return; }
  const now = romeNow(), t0 = Date.now();
  const nelPiano = now.date >= START && now.date <= END;
  const [a, b] = FASCE[fascia].map(hm);
  // [minuti da mezzanotte di oggi, titolo, testo]; dopo mezzanotte = 1440 + minuti
  let lista = nelPiano ? eventi(now.date).filter(([t]) => hm(t) >= a && hm(t) < b).map(([t, x, y]) => [hm(t), x, y]) : [];
  if (fascia === 'sera' && nelPiano) lista.push([1440, 'Magnesio', ''], [1455, 'Schermi spenti', 'A letto entro le 00:30']);
  lista.sort((x, y) => x[0] - y[0]);
  console.log(now, fascia, lista.map(x => x[0] + ' ' + x[1]));
  for (const [m, title, body] of lista) {
    const quando = t0 + (m - now.min) * 60000, attesa = quando - Date.now();
    if (attesa < -45 * 60000) { console.log('Saltata (in ritardo):', title); continue; }
    if (attesa > 0) await new Promise(r => setTimeout(r, attesa));
    await send(title, body);
  }
}
module.exports = { eventi };
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
