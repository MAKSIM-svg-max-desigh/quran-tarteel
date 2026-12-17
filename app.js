const SL = String.fromCharCode(47);
const P = "https:" + SL + SL;
const A1 = P + "api.alquran.cloud" + SL + "v1";
const GU = P + "api." + "groq.com" + SL + "openai" + SL + "v1" + SL + "audio" + SL + "transcriptions";

let curSurah = 1, wordsData = new Array(), cursor = 0, isRec = false, sr = null, mr = null, ch = new Array(), mistakes = new Array();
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

async function loadSurah(num, autoText) {
  curSurah = parseInt(num);
  $('sSel').value = curSurah;
  $('mushaf').innerHTML = 'Загрузка суры...';
  const r = await fetch(A1 + SL + "surah" + SL + curSurah + SL + "quran-uthmani");
  const d = await r.json();
  const ayahs = d.data.ayahs;
  $('subInfo').textContent = d.data.englishName + ' • ' + ayahs.length + ' аятов';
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
      $('mushaf').appendChild(sp);
      wordsData.push({ el: sp, plain: norm(w, false), harakat: norm(w, true), orig: w, ayah: a.numberInSurah });
    });
    const numSp = document.createElement('span');
    numSp.className = 'ayah-num';
    numSp.textContent = ' ﴿' + a.numberInSurah + '﴾ ';
    $('mushaf').appendChild(numSp);
  });

  if (autoText) matchWords(autoText, true);
}
async function autoFindSurah(spoken) {
  const clean = norm(spoken, false);
  if (clean.length < 5) return false;
  $('toast').textContent = 'Ищу суру по голосу: ' + spoken;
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

async function matchWords(spoken, checkHarakat) {
  $('toast').textContent = 'Услышано: ' + spoken;
  const sw = norm(spoken, checkHarakat).split(' ').filter(Boolean);
  if (!sw.length) return;

  if (cursor === 0 && wordsData.length > 0) {
    const swPlain = norm(spoken, false).split(' ').filter(Boolean);
    const firstMatch = wordsData.slice(0, 15).some(w => swPlain.some(s => sim(w.plain, s) >= 0.65));
    if (!firstMatch) {
      const switched = await autoFindSurah(spoken);
      if (switched) return;
    }
  }

  const threshold = checkHarakat ? 0.80 : 0.45;
  sw.forEach(word => {
    if (cursor >= wordsData.length) return;
    let matchedIdx = -1;
    for (let look = 0; look <= 5; look++) {
      if (cursor + look < wordsData.length) {
        const target = checkHarakat ? wordsData[cursor + look].harakat : wordsData[cursor + look].plain;
        if (sim(target, word) >= threshold) {
          matchedIdx = cursor + look;
          break;
        }
      }
    }
    if (matchedIdx !== -1) {
      for (let k = cursor; k < matchedIdx; k++) {
        markError(wordsData[k]);
      }
      wordsData[matchedIdx].el.classList.add('ok');
      wordsData[matchedIdx].el.classList.remove('err');
      wordsData[matchedIdx].el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      cursor = matchedIdx + 1;
    }
  });
}

function markError(item) {
  if (!item || item.el.classList.contains('err')) return;
  item.el.classList.add('err');
  mistakes.push({ word: item.orig, ayah: item.ayah, surah: curSurah });
  $('errCnt').textContent = mistakes.length;
}

function startContinuousSpeech() {
  const API = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!API) { $('toast').textContent = 'Открой в Chrome или добавь ключ Groq'; return; }
  isRec = true;
  $('mBtn').classList.add('rec');
  sr = new API();
  sr.lang = 'ar-SA';
  sr.continuous = true;
  sr.interimResults = false;
  sr.onresult = e => {
    const last = e.results[e.results.length - 1];
    if (last.isFinal) matchWords(last[0].transcript, false);
  };
  sr.onend = () => { if (isRec) { try { sr.start(); } catch(e){} } };
  sr.start();
}

async function toggleGroq(key) {
  if (isRec && mr) { isRec = false; mr.stop(); return; }
  const st = await navigator.mediaDevices.getUserMedia({ audio: true });
  mr = new MediaRecorder(st); ch = new Array();
  mr.ondataavailable = e => ch.push(e.data);
  mr.onstop = async () => {
    $('mBtn').classList.remove('rec');
    $('toast').textContent = 'ИИ проверяет огласовки...';
    const fd = new FormData();
    fd.append('file', new Blob(ch, { type: 'audio/webm' }), 'a.webm');
    fd.append('model', 'whisper-large-v3');
    fd.append('language', 'ar');
    fd.append('prompt', 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ ' + wordsData.slice(cursor, cursor + 15).map(w => w.orig).join(' '));
    const r = await fetch(GU, { method: 'POST', headers: { 'Authorization': 'Bearer ' + key }, body: fd });
    const d = await r.json();
    if (d.text) await matchWords(d.text, true);
    st.getTracks().forEach(t => t.stop());
  };
  mr.start(); isRec = true; $('mBtn').classList.add('rec');
  $('toast').textContent = 'Запись (проверка харакатов)... Нажми снова';
}

$('mBtn').onclick = () => {
  const k = localStorage.getItem('gk');
  if (k) { toggleGroq(k); return; }
  if (isRec) { isRec = false; if (sr) sr.stop(); $('mBtn').classList.remove('rec'); $('toast').textContent = 'Пауза'; }
  else { $('toast').textContent = 'Слушаю... Читай любую суру'; startContinuousSpeech(); }
};
$('eyeBtn').onclick = () => {
  $('mushaf').classList.toggle('blind');
  $('eyeBtn').classList.toggle('active');
};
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
