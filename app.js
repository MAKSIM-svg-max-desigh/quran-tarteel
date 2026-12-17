const SL = String.fromCharCode(47);
const P = "https:" + SL + SL;
const A1 = P + "api.alquran.cloud" + SL + "v1";
const A2 = P + "cdn.jsdelivr.net" + SL + "npm" + SL + "quran-json@3.1.2" + SL + "dist" + SL + "chapters" + SL + "ru";
const GU = P + "api." + "groq.com" + SL + "openai" + SL + "v1" + SL + "audio" + SL + "transcriptions";

let curA = new Array(), idx = 0, isRec = false, sr = null, mr = null, ch = new Array();

const $ = id => document.getElementById(id);

function norm(t) {
  return t.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g,'')
    .replace(/[أإآٱ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي')
    .replace(/[^\u0621-\u064A\s]/g,'').replace(/\s+/g,' ').trim();
}

function sim(a, b) {
  if (a === b) return 1;
  let l = a.length > b.length ? a : b, s = a.length > b.length ? b : a;
  if (!l.length) return 1;
  let c = new Array();
  for (let i = 0; i <= l.length; i++) {
    let v = i;
    for (let j = 0; j <= s.length; j++) {
      if (i === 0) c[j] = j;
      else if (j > 0) {
        let nv = c[j - 1];
        if (l[i - 1] !== s[j - 1]) nv = Math.min(nv, v, c[j]) + 1;
        c[j - 1] = v; v = nv;
      }
    }
    if (i > 0) c[s.length] = v;
  }
  return (l.length - c[s.length]) / l.length;
}

async function loadS() {
  const num = $('sSel').value || 1;
  $('aBox').textContent = 'Загрузка суры...';
  try {
    const r = await fetch(A1 + SL + "surah" + SL + num + SL + "quran-uthmani");
    const d = await r.json();
    curA = d.data.ayahs.map(x => x.text);
  } catch (e) {
    try {
      const r2 = await fetch(A2 + SL + num + ".json");
      const d2 = await r2.json();
      curA = d2.verses.map(v => v.text);
    } catch (e2) {
      $('aBox').textContent = 'Ошибка сети. Проверь интернет.';
      return;
    }
  }
  $('aSel').innerHTML = '';
  curA.forEach((_, i) => $('aSel').add(new Option('Аят ' + (i + 1), i)));
  idx = 0;
  showA();
}

function showA() {
  idx = parseInt($('aSel').value || 0);
  if (!curA[idx]) return;
  const h = $('hMode').checked;
  $('aBox').innerHTML = '';
  curA[idx].split(' ').forEach(w => {
    const sp = document.createElement('span');
    sp.textContent = w;
    sp.className = 'w' + (h ? ' hid' : '');
    sp.dataset.n = norm(w);
    $('aBox').appendChild(sp);
    $('aBox').appendChild(document.createTextNode(' '));
  });
  $('st').textContent = 'Готов к чтению. Нажми микрофон.';
}

function check(txt) {
  const sw = norm(txt).split(' ').filter(Boolean);
  document.querySelectorAll('.w').forEach((sp, i) => {
    sp.classList.remove('hid');
    const tn = sp.dataset.n;
    if (!tn) return;
    let best = 0;
    for (let o = -1; o <= 2; o++) if (sw[i + o]) best = Math.max(best, sim(tn, sw[i + o]));
    if (best >= 0.7) { sp.classList.add('ok'); sp.classList.remove('err'); }
    else if (sw.length > i) { sp.classList.add('err'); sp.classList.remove('ok'); }
  });
  $('st').textContent = 'Услышано: ' + txt;
}

function runB() {
  const API = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!API) { $('st').textContent = 'Открой в Chrome или добавь ключ Groq.'; return; }
  if (isRec && sr) { sr.stop(); return; }
  sr = new API(); sr.lang = 'ar-SA'; sr.continuous = true; sr.interimResults = true;
  sr.onstart = () => { isRec = true; $('mBtn').classList.add('rec'); $('st').textContent = 'Слушаю... Читай аят вслух'; };
  sr.onresult = e => { let t = ''; for (let i = 0; i < e.results.length; i++) t += e.results[i].item(0).transcript + ' '; check(t.trim()); };
  sr.onerror = e => { $('st').textContent = 'Ошибка: ' + e.error; };
  sr.onend = () => { isRec = false; $('mBtn').classList.remove('rec'); };
  sr.start();
}

async function runG(k) {
  if (isRec && mr) { mr.stop(); return; }
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: true });
    mr = new MediaRecorder(st); ch = new Array();
    mr.ondataavailable = e => ch.push(e.data);
    mr.onstop = async () => {
      isRec = false; $('mBtn').classList.remove('rec');
      $('st').textContent = 'ИИ проверяет чтение...';
      const fd = new FormData();
      fd.append('file', new Blob(ch, { type: 'audio/webm' }), 'a.webm');
      fd.append('model', 'whisper-large-v3'); fd.append('language', 'ar'); fd.append('prompt', curA[idx] || '');
      try {
        const r = await fetch(GU, { method: 'POST', headers: { 'Authorization': 'Bearer ' + k }, body: fd });
        const d = await r.json();
        if (d.text) check(d.text); else $('st').textContent = 'Ошибка Groq';
      } catch (err) { $('st').textContent = 'Ошибка сети'; }
      st.getTracks().forEach(t => t.stop());
    };
    mr.start(); isRec = true; $('mBtn').classList.add('rec');
    $('st').textContent = 'Запись... Нажми снова, когда закончишь';
  } catch (e) { $('st').textContent = 'Разреши доступ к микрофону'; }
}

$('sSel').onchange = loadS;
$('aSel').onchange = showA;
$('hMode').onchange = showA;
$('boxArea').onclick = () => { const x = document.querySelector('.hid'); if (x) x.classList.remove('hid'); };
$('prevBtn').onclick = () => { if (idx > 0) { $('aSel').value = idx - 1; showA(); } };
$('rstBtn').onclick = showA;
$('nextBtn').onclick = () => { if (idx < curA.length - 1) { $('aSel').value = idx + 1; showA(); } };
$('mBtn').onclick = () => { const k = localStorage.getItem('gk'); if (k) runG(k); else runB(); };
$('setBtn').onclick = () => { $('mod').style.display = 'flex'; };
$('saveBtn').onclick = () => { localStorage.setItem('gk', $('gKey').value.trim()); $('mod').style.display = 'none'; };

(async () => {
  $('gKey').value = localStorage.getItem('gk') || '';
  for (let i = 1; i <= 114; i++) $('sSel').add(new Option('Сура ' + i, i));
  loadS();
  try {
    const r = await fetch(A1 + SL + "surah");
    const d = await r.json();
    const cur = $('sSel').value;
    $('sSel').innerHTML = '';
    d.data.forEach(x => $('sSel').add(new Option(x.number + '. ' + x.englishName + ' (' + x.name + ')', x.number)));
    $('sSel').value = cur;
  } catch (e) {}
})();
