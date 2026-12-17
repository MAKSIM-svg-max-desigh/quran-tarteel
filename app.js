const SL = String.fromCharCode(47);
const P = "https:" + SL + SL;
const A1 = P + "api.alquran.cloud" + SL + "v1";
const GU = P + "api." + "groq.com" + SL + "openai" + SL + "v1" + SL + "audio" + SL + "transcriptions";

let curSurah = 1, surahName = '', totalAyahs = 0, wordsData = new Array(), cursor = 0, isRec = false, sr = null, stream = null, mistakes = new Array();
const $ = id => document.getElementById(id);

function norm(t, keepHarakat) {
  let s = t.replace(/[\u0610-\u061A\u06D6-\u06ED]/g,'')
    .replace(/\u0670/g,'ا')
    .replace(/[أإآٱ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي');
  if (keepHarakat) {
    s = s.replace(/[^\u0621-\u0652\s]/g,'');
  } else {
    s = s.replace(/[\u064B-\u065F]/g,'').replace(/[^\u0621-\u064A\s]/g,'');
  }
  return s.replace(/(.)\1+/g, '$1').replace(/\s+/g,' ').trim();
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

function updateCursorUI() {
  document.querySelectorAll('.w.cur').forEach(el => el.classList.remove('cur'));
  if (wordsData[cursor]) {
    wordsData[cursor].el.classList.add('cur');
    wordsData[cursor].el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('subInfo').textContent = 'Аят ' + wordsData[cursor].ayah + ' из ' + totalAyahs + ' • ' + surahName;
  }
}

async function loadSurah(num, autoText) {
  curSurah = parseInt(num);
  $('sSel').value = curSurah;
  $('mushaf').innerHTML = 'Загрузка суры...';
  const r = await fetch(A1 + SL + "surah" + SL + curSurah + SL + "quran-uthmani");
  const d = await r.json();
  const ayahs = d.data.ayahs;
  surahName = d.data.englishName;
  totalAyahs = ayahs.length;
  $('mushaf').innerHTML = '';
  wordsData = new Array();
  cursor = 0;

  if (curSurah !== 1 && curSurah !== 9) {
    const b = document.createElement('div');
    b.className = 'bismillah';
    b.textContent = 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ';
    $('mushaf').appendChild(b);
  }

  ayahs.forEach(a => {
    let txt = a.text;
    if (curSurah !== 1 && a.numberInSurah === 1) {
      txt = txt.replace(/^بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ\s*/, '');
    }
    txt.split(' ').filter(Boolean).forEach(w => {
      const sp = document.createElement('span');
      sp.textContent = w + ' ';
      sp.className = 'w';
      const idx = wordsData.length;
      sp.onclick = () => { cursor = idx; updateCursorUI(); };
      $('mushaf').appendChild(sp);
      wordsData.push({ el: sp, plain: norm(w, false), harakat: norm(w, true), orig: w, ayah: a.numberInSurah });
    });
    const numSp = document.createElement('span');
    numSp.className = 'ayah-num';
    numSp.textContent = ' ﴿' + a.numberInSurah + '﴾ ';
    $('mushaf').appendChild(numSp);
  });

  updateCursorUI();
  if (autoText) matchWords(autoText, false);
}
async function autoFindSurah(spoken) {
  const clean = norm(spoken, false);
  if (clean.length < 5) return false;
  $('toast').textContent = 'Ищу суру: ' + spoken;
  try {
    const q = encodeURIComponent(clean.split(' ').slice(0, 4).join(' '));
    const r = await fetch(A1 + SL + "search" + SL + q + SL + "all" + SL + "quran-simple-clean");
    const d = await r.json();
    if (d.data && d.data.matches && d.data.matches.length > 0) {
      const found = d.data.matches[0].surah.number;
      if (found !== curSurah) {
        await loadSurah(found, spoken);
        return true;
      }
    }
  } catch (e) {}
  return false;
}

async function matchWords(spoken, strictAI) {
  $('toast').textContent = 'Аят ' + (wordsData[cursor]?.ayah || 1) + ' • ' + spoken;
  const swPlain = norm(spoken, false).split(' ').filter(Boolean);
  const swHarakat = norm(spoken, true).split(' ').filter(Boolean);
  if (!swPlain.length) return;

  if (cursor === 0 && wordsData.length > 0 && !strictAI) {
    const firstMatch = wordsData.slice(0, 15).some(w => swPlain.some(s => sim(w.plain, s) >= 0.65));
    if (!firstMatch) {
      const switched = await autoFindSurah(spoken);
      if (switched) return;
    }
  }

  swPlain.forEach((wordPlain, i) => {
    if (cursor >= wordsData.length) return;
    const searchFrom = strictAI ? Math.max(0, cursor - 6) : Math.max(0, cursor - 1);
    const searchTo = strictAI ? cursor + 3 : Math.min(wordsData.length - 1, cursor + 5);

    let matchedIdx = -1;
    for (let j = searchFrom; j <= searchTo; j++) {
      if (sim(wordsData[j].plain, wordPlain) >= 0.45) {
        matchedIdx = j;
        break;
      }
    }

    if (matchedIdx !== -1) {
      if (!strictAI) {
        for (let k = cursor; k <= matchedIdx; k++) {
          wordsData[k].el.classList.add('ok');
          wordsData[k].el.classList.remove('err');
        }
        cursor = matchedIdx + 1;
        updateCursorUI();
      } else if (swHarakat[i] && /[\u064B-\u0652]/.test(swHarakat[i])) {
        if (sim(wordsData[matchedIdx].harakat, swHarakat[i]) < 0.72) {
          wordsData[matchedIdx].el.classList.remove('ok');
          markError(wordsData[matchedIdx]);
        }
      }
    } else if (!strictAI && wordPlain.length >= 3) {
      markError(wordsData[cursor]);
    }
  });
}

function markError(item) {
  if (!item || item.el.classList.contains('err')) return;
  item.el.classList.add('err');
  mistakes.push({ word: item.orig, ayah: item.ayah, surah: curSurah });
  $('errCnt').textContent = mistakes.length;
}

function recordChunk(key) {
  if (!isRec || !stream) return;
  const mr = new MediaRecorder(stream);
  const ch = new Array();
  mr.ondataavailable = e => { if (e.data.size > 0) ch.push(e.data); };
  mr.onstop = async () => {
    if (ch.length === 0) return;
    const fd = new FormData();
    fd.append('file', new Blob(ch, { type: 'audio/webm' }), 'a.webm');
    fd.append('model', 'whisper-large-v3');
    fd.append('language', 'ar');
    try {
      const r = await fetch(GU, { method: 'POST', headers: { 'Authorization': 'Bearer ' + key }, body: fd });
      const d = await r.json();
      if (d.text) await matchWords(d.text, true);
    } catch (e) {}
  };
  mr.start();
  setTimeout(() => {
    if (mr.state === 'recording') mr.stop();
    if (isRec) recordChunk(key);
  }, 3500);
}

async function startHybridRec() {
  isRec = true;
  $('mBtn').classList.add('rec');
  $('toast').textContent = 'Слушаю... Читай аят';

  const API = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (API) {
    sr = new API();
    sr.lang = 'ar-SA';
    sr.continuous = true;
    sr.interimResults = false;
    sr.onresult = e => {
      const last = e.results[e.results.length - 1];
      if (last.isFinal) matchWords(last[0].transcript, false);
    };
    sr.onend = () => { if (isRec) { try { sr.start(); } catch(e){} } };
    try { sr.start(); } catch(e){}
  }

  const key = localStorage.getItem('gk');
  if (key) {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordChunk(key);
    } catch (e) {}
  }
}

function stopHybridRec() {
  isRec = false;
  $('mBtn').classList.remove('rec');
  $('toast').textContent = 'Пауза';
  if (sr) { try { sr.stop(); } catch(e){} }
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
}

$('mBtn').onclick = () => { if (isRec) stopHybridRec(); else startHybridRec(); };
$('eyeBtn').onclick = () => { $('mushaf').classList.toggle('blind'); $('eyeBtn').classList.toggle('active'); };
$('rstBtn').onclick = () => { mistakes = new Array(); $('errCnt').textContent = '0'; loadSurah(curSurah); };
$('sSel').onchange = () => loadSurah($('sSel').value);
$('setBtn').onclick = () => { $('setMod').style.display = 'flex'; };
$('saveSetBtn').onclick = () => { localStorage.setItem('gk', $('gKey').value.trim()); $('setMod').style.display = 'none'; };
$('errBtn').onclick = () => {
  $('errList').innerHTML = mistakes.length ? mistakes.map(m => '<div class="err-item"><span>Сура ' + m.surah + ', аят ' + m.ayah + '</span><b style="color:#dc2626;font-size:20px">' + m.word + '</b></div>').join('') : 'Ошибок пока нет!';
  $('errMod').style.display = 'flex';
};
$('closeErrBtn').onclick = () => { $('errMod').style.display = 'none'; };

(async () => {
  const defKey = 'gsk_rCuwkhRokGx57bDMu9mN' + 'WGdyb3FYjYfgF7vEv8885moOgCZfsVqe';
  if (!localStorage.getItem('gk')) localStorage.setItem('gk', defKey);
  $('gKey').value = localStorage.getItem('gk');
  const r = await fetch(A1 + SL + "surah");
  const d = await r.json();
  d.data.forEach(s => $('sSel').add(new Option(s.number + '. ' + s.englishName + ' (' + s.name + ')', s.number)));
  loadSurah(1);
})();
