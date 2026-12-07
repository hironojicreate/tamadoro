// リズムの進め方（設計は docs/rhythm-design.md）
//   4しょうせつの がくふが はじめから ぜんぶ 見えていて（2しょうせつ × 2行）、拍ごとに たての せんが すすむ。
//   それに 合わせて おす。★（拍）は おした しゅんかんだけ、音符は 長さだけ おしつづける
//   はじめの カウントは 2しょうせつ（2/4 は 4しょうせつ）。その あいだに がくふを 読む
//   拍は 音の時計（AudioContext）で きめる。メトロノーム・おてほん・うしろの リズムは、はじめに まとめて 予約して 鳴らす
//   おした・はなした 時刻は「そのとき スピーカーから 出ていた 音」の 時刻に なおして くらべる（TamaSound.heardTime）
//   さらに「ちょうせい」で はかった その端末の ずれを ひく（ブルートゥースの イヤホンなど）
//
//   どこを おしても いい（画面の どこでも・パソコンの スペースキーなど）
//   ぴったり（±0.10びょう）・いいね（±0.18びょう）・もう少し！（長さの はんぶん まで おさないで はなした）・おしい！（休符まで おしつづけた）
//   ミス（おさなかった・休符で あたらしく おした）
//   おわったら せいかくさ（%。rhythmAccuracy）を 出し、ドロップは せいかくさと 入りの ミスで きめる（RHYTHM_GRADES：金・そのレベルの 色 は つぎの もんだい、はいいろ・なし は おなじ もんだい）
//   はんていは 文字で 出さず、色で 見せる（ぴったりは 金色＋キラッと ★、いいね みどり、もう少し！・おしい！ オレンジ、ミス はいいろ・休符は 赤）
//   1しょうせつの 入りが ぜんぶ ぴったりなら 金の ドロップが とぶ
//   はやさの スタンプ：tempos の ある レベルは はやさを えらべる。クリアした はやさに スタンプ（はくは ♩=60・80・120 ぜんぶで つぎへ）
//   楽器：レベル選びで えらぶと、おした 音・おてほんが その 楽器に なる（rhythmDrawInstruments。音は TamaSound.INSTRUMENTS）
//   つくる（⑥）：カードを ならべて じぶんの リズムを つくり、それを えんそう する（rhythmShowMaker）

const RHYTHM_OFFSET_KEY = 'tamadoro.rhythm.offset'; // ずれの ちょうせいの けっか（秒。プラスは おそめに おす）

// 長さは ティック（4ぶおんぷ ＝ 12。8ぶ 6・16ぶ 3・3れんぷの 8ぶ 4・ふてん4ぶ 18・ふてん8ぶ 9）
const RHYTHM_TPQ = 12;

// ひょうし：bar（1しょうせつの ティック）、pulse（拍 ＝ ピッの 間かく。6/8 は ♩.）
const RHYTHM_METERS = {
    '4/4': { bar: 48, pulse: 12, top: 4, bottom: 4 },
    '2/4': { bar: 24, pulse: 12, top: 2, bottom: 4 },
    '3/4': { bar: 36, pulse: 12, top: 3, bottom: 4 },
    '6/8': { bar: 36, pulse: 18, top: 6, bottom: 8 },
};

// セル：リズムの かたまり。ev は [ティック, 'n' 音符 / 'r' 休符 / 's' ★, ことば, 'tie'（つぎの 音と タイ）]
//   ことばの「|」は 1拍ずつ ずらして 書く（ター|アー）。タイの うしろの 音・ふてんの ぶんの ことばは がくふに 出さない
const RHYTHM_CELLS = {
    p: { ev: [[12, 's', '']] },                                          // ★（拍）
    q: { ev: [[12, 'n', 'タン']] },                                      // 4ぶおんぷ
    r: { ev: [[12, 'r', 'ウン']] },                                      // 4ぶきゅうふ
    e: { ev: [[6, 'n', 'タ'], [6, 'n', 'タ']] },                         // 8ぶおんぷ 2こ
    re: { ev: [[6, 'r', 'ウ'], [6, 'n', 'タ']] },                        // ウタ
    er: { ev: [[6, 'n', 'タ'], [6, 'r', 'ウ']] },                        // タウ
    h: { ev: [[24, 'n', 'ター|アー']] },                                 // 2ぶおんぷ
    hr: { ev: [[24, 'r', 'ウー|ン']] },                                  // 2ぶきゅうふ
    dh: { ev: [[36, 'n', 'ター|アー']] },                                // ふてん2ぶおんぷ（ふてんの ぶんは ことばを 書かない）
    dq: { ev: [[18, 'n', 'ター'], [6, 'n', 'タ']] },                     // ふてん4ぶ＋8ぶ
    syn: { ev: [[6, 'n', 'タ'], [12, 'n', 'ターン'], [6, 'n', 'タ']] },  // シンコペーション
    tqe: { ev: [[12, 'n', 'ター', 'tie'], [6, 'n', 'ア'], [6, 'n', 'タ']] },        // ♩‿♪ ♪
    tqq: { ev: [[12, 'n', 'ター', 'tie'], [12, 'n', 'アー']] },                     // ♩‿♩
    tee: { ev: [[6, 'n', 'タ'], [6, 'n', 'ター', 'tie'], [6, 'n', 'ア'], [6, 'n', 'タ']] }, // ♪♪‿♪♪
    s4: { ev: [[3, 'n', 'タ'], [3, 'n', 'カ'], [3, 'n', 'タ'], [3, 'n', 'カ']] },  // タカタカ
    es: { ev: [[6, 'n', 'タン'], [3, 'n', 'タ'], [3, 'n', 'カ']] },               // タンタカ
    se: { ev: [[3, 'n', 'タ'], [3, 'n', 'カ'], [6, 'n', 'タン']] },               // タカタン
    dE: { ev: [[9, 'n', 'タッ'], [3, 'n', 'カ']] },                               // タッカ
    rs3: { ev: [[3, 'r', 'ウ'], [3, 'n', 'カ'], [3, 'n', 'タ'], [3, 'n', 'カ']] }, // ウカタカ
    s2rs: { ev: [[3, 'n', 'タ'], [3, 'n', 'カ'], [3, 'r', 'ウ'], [3, 'n', 'カ']] }, // タカウカ
    ses: { ev: [[3, 'n', 'タ'], [6, 'n', 'タン'], [3, 'n', 'タ']] },              // タタンタ
    t3: { ev: [[4, 'n', 'タ'], [4, 'n', 'タ'], [4, 'n', 'タ']], tuplet: 3 },      // 3れんぷ
    d6: { ev: [[18, 'n', 'ター']] },                                     // 6/8：♩.
    qe6: { ev: [[12, 'n', 'タン'], [6, 'n', 'タ']] },                    // 6/8：♩♪
    e36: { ev: [[6, 'n', 'タ'], [6, 'n', 'タ'], [6, 'n', 'タ']] },       // 6/8：♪♪♪
    r6: { ev: [[12, 'r', 'ウン'], [6, 'n', 'タ']] },                     // 6/8：𝄽♪
};
Object.values(RHYTHM_CELLS).forEach(cell => { cell.ticks = cell.ev.reduce((sum, e) => sum + e[0], 0); });

// 2はくの カード（教芸「２びょうしで リズムあそび」の ２拍子のリズムの例 ＋ ターアー）
const RHYTHM_CARDS = [
    ['q', 'q'], ['e', 'q'], ['q', 'e'], ['e', 'e'], ['q', 'r'],
    ['r', 'q'], ['e', 'r'], ['r', 'e'], ['re', 'q'], ['re', 're'], ['h'],
];

const RHYTHM_PX = 100;      // 1はく（4ぶおんぷ）の はば（px）。16ぶ・3れんぷの レベルは ひろく
const RHYTHM_PX_FINE = 150;
const RHYTHM_BARLINE_GAP = 24; // しょうせつの せんは 1拍めの 音符の すこし まえ（px）

// 長さの ゲージ：長さの はんぶん おすと 75%（ここまでで 長さ OK）、75% おすと 100%（いっぱい ＝ 長さ ぴったり）
//   ゲージが RHYTHM_PASS に とどかない うちに はなすと「もう少し！」。目安の せんは 出さない（ねらわせない）
const RHYTHM_PASS = 0.75;
const RHYTHM_GAUGE_BARS = 1; // ゲージを 見せる しょうせつの 数（はじめから。null で ぜんぶ）。見せなくても 長さは はかる
const RHYTHM_SYL_KEY = 'tamadoro.rhythm.syllables'; // よみがな：none（なし。さいしょは これ）・first（はじめの 1しょうせつ）・all
const RHYTHM_SYL_FIRST_BARS = 1; // 「はじめ」で よみがなを 書く しょうせつの 数

function rhythmGauge(tg, p) {
    const x = Math.min(1, Math.max(0, p));
    return x < 0.5 ? x * 1.5 : Math.min(1, 0.75 + (x - 0.5));
}

const rhythm = {
    run: null,
    raf: 0,
    inputBound: false,
    press: null,     // いま おしている もの（{ pointerId } か { code }）
    tone: null,      // おしている あいだの 音
    tempoChoice: {}, // レベルごとに えらんだ はやさ（この あいだだけ おぼえる）
    next: null,      // つぎも おなじ もんだい（ずれが あった とき）：{ level, bars, backingBars, bpm }
    instrument: null, // えらんだ 楽器（TamaSound.INSTRUMENTS の id。null は いつもの 音。この あいだだけ おぼえる）
    shown: [],        // レベル選びに 出して いる 楽器
    maker: null,      // つくる：{ level, hand（カード）, placed（[{ start, card }]）}
    made: null,       // つくる：できた リズム { level, bars }。ドロップを とったら けして、つぎは あたらしく つくる
};

// ---------- 楽器（段4） ----------
//   レベル選びの 下に「がっき」：いつもの 音 ＋ 楽器 3つ。タブを かえるたび（レベル選びに もどるたび）に 引きなおす
//   出る 楽器は ひらいた まとまりの 楽器（MODES.rhythm.instruments）。えらんだ 楽器は 引きなおしても のこす
//   のびる 楽器は おしている あいだ のびる。たたく 楽器は 1かい。シロフォン・スネア・マラカスは 2分音符 いじょうで トレモロ
//   ちょうせいは いつも いつもの 音（ずれを はかる ため）
const RHYTHM_INSTRUMENT_SHOW = 3;
const RHYTHM_ROLL_TICKS = 24; // この 長さ（2分音符）いじょうの 音符で トレモロ
const RHYTHM_INSTRUMENT_ICON = id => `img/instruments/${id || 'default'}.svg`;

// ひらいた まとまりの 楽器（ならびは MODES.rhythm.instruments の じゅん）
function rhythmInstrumentPool() {
    const mode = MODES.rhythm;
    const open = level => level === 1 || mode.isUnlocked(level);
    return Object.entries(mode.instruments)
        .filter(([group]) => mode.levels.some((def, i) => def.group === group && open(i + 1)))
        .flatMap(([, ids]) => ids);
}

// 3つ 引く（えらんで いる 楽器は のこす）。ならびは プールの じゅん
function rhythmDrawInstruments() {
    const pool = rhythmInstrumentPool();
    if (!pool.includes(rhythm.instrument)) rhythm.instrument = null;
    const rest = pool.filter(id => id !== rhythm.instrument);
    for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    const picks = (rhythm.instrument ? [rhythm.instrument] : []).concat(rest).slice(0, RHYTHM_INSTRUMENT_SHOW);
    rhythm.shown = pool.filter(id => picks.includes(id));
    rhythmRenderInstruments();
}

// レベル選びの「がっき」を つくりなおす（楽器が まだ ない ときは 出さない）
function rhythmRenderInstruments() {
    const container = document.querySelector('.select-level-buttons');
    if (!container) return;
    let box = document.getElementById('rhythmInstruments');
    if (!rhythm.shown.length) {
        if (box) box.remove();
        return;
    }
    if (!box) {
        box = document.createElement('div');
        box.id = 'rhythmInstruments';
        box.className = 'rhythm-instruments';
        box.addEventListener('click', e => {
            const button = e.target.closest('.rh-inst');
            if (button) rhythmPickInstrument(button.dataset.inst || null);
        });
    }
    container.appendChild(box); // いつも いちばん した
    const item = id => {
        const name = id ? TamaSound.INSTRUMENTS[id].name : 'いつもの 音';
        return `<button type="button" class="rh-inst${(rhythm.instrument || null) === id ? ' on' : ''}" data-inst="${id || ''}" aria-pressed="${(rhythm.instrument || null) === id}">`
            + `<img src="${RHYTHM_INSTRUMENT_ICON(id)}" alt=""><span>${name}</span></button>`;
    };
    box.innerHTML = '<span class="rh-inst-label">がっき</span>' + [null, ...rhythm.shown].map(item).join('');
}

// 楽器を えらぶ（ためしに 1かい 鳴らす）
function rhythmPickInstrument(id) {
    rhythm.instrument = id && TamaSound.INSTRUMENTS[id] ? id : null;
    document.querySelectorAll('#rhythmInstruments .rh-inst').forEach(b => {
        const on = (b.dataset.inst || null) === rhythm.instrument;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on);
    });
    TamaSound.unlock();
    const when = TamaSound.now() + 0.05;
    if (rhythm.instrument) TamaSound.instrumentNote(rhythm.instrument, when, 0.45);
    else TamaSound.tone(when, 0.45);
}

// いま つかう 楽器（ちょうせいは いつもの 音）
function rhythmInstrumentOf(run) {
    return run && run.def.calibrate ? null : rhythm.instrument;
}

// おした ときに トレモロ するか：いちばん ちかい 音符が 2分音符 いじょう
function rhythmRollAt(run, heard) {
    if (!run || run.phase !== 'play' || !run.start) return false;
    const t = heard - run.start - rhythmOffset();
    let best = null;
    run.tl.targets.forEach(tg => {
        if (tg.star || Math.abs(t - tg.t) > run.def.good) return;
        if (!best || Math.abs(t - tg.t) < Math.abs(t - best.t)) best = tg;
    });
    return !!best && best.ticks >= RHYTHM_ROLL_TICKS;
}

// ---------- はやさの スタンプ ----------
//   tamadoro.rhythm.stamps：{ v: dataVersion, levels: { '2': [80, 60] } }（dataVersion が ちがえば からっぽ）
const RHYTHM_STAMPS_KEY = 'tamadoro.rhythm.stamps';

function rhythmStampData() {
    const data = TamaStore.readJSON(RHYTHM_STAMPS_KEY, null);
    const v = MODES.rhythm.dataVersion;
    return data && data.v === v && data.levels ? data : { v, levels: {} };
}

function rhythmStamps(level) {
    return rhythmStampData().levels[level] || [];
}

function rhythmSetStamps(level, list) {
    const data = rhythmStampData();
    data.levels[level] = list;
    TamaStore.writeJSON(RHYTHM_STAMPS_KEY, data);
}

function rhythmClearStamps() {
    localStorage.removeItem(RHYTHM_STAMPS_KEY);
}

function rhythmStampsComplete(level) {
    const def = MODES.rhythm.levels[level - 1];
    const got = rhythmStamps(level);
    return !!(def && def.tempos) && def.tempos.every(bpm => got.includes(bpm));
}

// その はやさを えらべるか（きほんの はやさは いつも。ほかは きほんを クリアしてから）
function rhythmTempoOpen(level, bpm) {
    const def = MODES.rhythm.levels[level - 1];
    return bpm === def.tempos[0] || rhythmStamps(level).includes(def.tempos[0]);
}

// ぜんぶ スタンプを もらった はくの レベルは「おまかせ」（はやさが ランダム）も えらべる。さいしょは おまかせ
function rhythmTempoRandom(level) {
    return !!MODES.rhythm.levels[level - 1].stampUnlock && rhythmStampsComplete(level);
}

// こんどの はやさ：えらんだ はやさ → おまかせ（ランダム）→ まだ スタンプの ない はやさ → きほん
//   rhythm.tempoChoice[level] は はやさ（数）か 'random'（おまかせ）
function rhythmPickTempo(level) {
    const def = MODES.rhythm.levels[level - 1];
    if (!def.tempos) return def.bpm;
    const choice = rhythm.tempoChoice[level];
    if (typeof choice === 'number' && rhythmTempoOpen(level, choice)) return choice;
    if (rhythmTempoRandom(level)) return rhythmPick(def.tempos);
    const got = rhythmStamps(level);
    return def.tempos.find(bpm => !got.includes(bpm) && rhythmTempoOpen(level, bpm)) || def.tempos[0];
}

function rhythmTempoName(def, bpm) {
    const k = def.tempos.indexOf(bpm);
    const name = def.tempoNames ? `${def.tempoNames[k]} ` : '';
    return `${name}${def.meter === '6/8' ? '♩.' : '♩'}=${bpm}`;
}

// レベル選びの ボタンの 下の スタンプ（モードの refreshLevelExtras から）
function rhythmShowLevelStamps() {
    MODES.rhythm.levels.forEach((def, i) => {
        const level = i + 1;
        const lock = document.getElementById(`lock${level}`);
        if (!def.tempos || !lock) return;
        let box = lock.querySelector('.level-stamps');
        if (!box) {
            box = document.createElement('div');
            box.className = 'level-stamps';
            lock.appendChild(box);
        }
        const got = rhythmStamps(level);
        box.innerHTML = def.tempos.map(bpm => `<span class="level-stamp${got.includes(bpm) ? ' on' : ''}">${def.tempoNames ? def.tempoNames[def.tempos.indexOf(bpm)] : bpm}</span>`).join('');
    });
}

// rescue：えらんだ レベルの 手前までは ドロップ（解放に いる数）と スタンプ（ぜんぶ）
function rhythmRestoreLevels() {
    const selected = parseInt(document.getElementById('levelSlider').value);
    const levels = {};
    MODES.rhythm.levels.forEach((def, i) => {
        const level = i + 1;
        const count = level < selected ? currentMode.coinsToUnlock(level + 1) : 0;
        const image = count > 0 ? problemState.levelToImage[level] : null;
        rescueSaveCoinInfo(level, { image, count });
        if (def.tempos && level < selected) levels[level] = [...def.tempos];
    });
    TamaStore.writeJSON(RHYTHM_STAMPS_KEY, { v: MODES.rhythm.dataVersion, levels });
}

function rhythmLevelDef() {
    return currentMode.levels[problemState.level - 1];
}

function rhythmOffset() {
    const value = TamaStore.readJSON(RHYTHM_OFFSET_KEY, 0);
    return typeof value === 'number' ? value : 0;
}

function rhythmMeter(def) {
    return RHYTHM_METERS[def.meter || '4/4'];
}

function rhythmPick(list) {
    return list[Math.floor(Math.random() * list.length)];
}


// ---------- しょうせつを つくる ----------

// セルを pos から to まで ならべる（2はくの セルは 1・3拍め、3はくは しょうせつの はじめ だけ）
function rhythmCellFits(id, pos, to, meter) {
    const ticks = RHYTHM_CELLS[id].ticks;
    if (ticks > to - pos) return false;
    if (ticks === 24 && meter.bar !== 24 && pos % 24 !== 0) return false;
    if (ticks === 36 && meter.pulse === 12 && pos !== 0) return false;
    return true;
}

function rhythmFill(ids, meter, from, to) {
    const out = [];
    let pos = from;
    while (pos < to) {
        const fits = ids.filter(id => rhythmCellFits(id, pos, to, meter));
        if (!fits.length) return null;
        const id = rhythmPick(fits);
        out.push(id);
        pos += RHYTHM_CELLS[id].ticks;
    }
    return out;
}

// 2はくの カードを ならべて、あまりは 1はくの セルで
function rhythmFillCards(def, meter, to) {
    const out = [];
    let pos = 0;
    while (to - pos >= 24) {
        const card = rhythmPick(RHYTHM_CARDS.filter(c => c.every(id => def.cells.includes(id))));
        out.push(...card);
        pos += 24;
    }
    const rest = rhythmFill(def.cells.filter(id => RHYTHM_CELLS[id].ticks === 12), meter, pos, to);
    return rest ? out.concat(rest) : null;
}

function rhythmRestTicks(bar) {
    return bar.flatMap(id => RHYTHM_CELLS[id].ev).filter(e => e[1] === 'r').reduce((sum, e) => sum + e[0], 0);
}

// 1しょうせつ（b は なんばんめ、n は ぜんぶで いくつ）
//   endRest：さいごの 拍は 休符。endCell：さいごは その セル。phrase：2しょうせつ ずつ（1つめの おわりは 音符、2つめは 休符）
function rhythmMakeBar(def, b, n) {
    const meter = rhythmMeter(def);
    if (def.beat) return Array(meter.bar / meter.pulse).fill('p');
    const last = b === n - 1;
    for (let tries = 0; tries < 200; tries++) {
        let tail = null;
        if (def.phrase) tail = b % 2 === 1 ? 'r' : rhythmPick(['q', 'e', 're'].filter(id => def.cells.includes(id)));
        else if (last && def.endRest) tail = 'r';
        else if (last && def.endCell) tail = def.endCell;
        const bodyTo = meter.bar - (tail ? RHYTHM_CELLS[tail].ticks : 0);
        const body = def.cards ? rhythmFillCards(def, meter, bodyTo) : rhythmFill(def.cells, meter, 0, bodyTo);
        if (!body) continue;
        const bar = tail ? [...body, tail] : body;
        if (rhythmRestTicks(bar) * 2 > meter.bar) continue; // やすみは はんぶん まで
        return bar;
    }
    return meter.pulse === 18 ? ['d6', 'd6'] : Array(meter.bar / 12).fill('q');
}

// ---------- 4しょうせつの かたち（はじまり・つなぎ・もりあがり・おわり） ----------
//   1しょうせつめ：はじまり（拍の 頭から 入る。むずかしい ときは 裏から：ウタ など）
//   2しょうせつめ：つなぎ（おわりで ひと息：休符 か 長い 音）
//   3しょうせつめ：もりあがり（1しょうせつめの まえ はんぶんを のこして、うしろは 休符なしで こまかく。音の 数が 1しょうせつめより おおい）
//   4しょうせつめ：おわり（2しょうせつめの まえ はんぶんを のこして、さいごの 拍は 休符。その まえの 拍は タン・ウタ・タカタン）
//   はじめの 2しょうせつが たね、うしろの 2しょうせつは その へんか。
const RHYTHM_SHAPE = true;      // false で まえの つくりかた（しょうせつを ばらばらに）
const RHYTHM_OFFBEAT = 0.2;      // 裏から はじまる もんだいの わりあい（その レベルで ドロップを とった あと）
const RHYTHM_OFF_START = ['re', 'rs3', 'r6'];   // 裏から はじまる セル
// 4しょうせつめの おわり：さいごの 拍は 休符、その まえの 拍は タン・ウタ・タカタン の どれか（タンを おおく）
const RHYTHM_ENDING = [['q', 6], ['re', 1], ['se', 1]];
const RHYTHM_BREATH = ['r', 'h', 'dh', 'd6'];   // つなぎの ひと息（休符 か 長い 音。ない レベルは 4ぶおんぷ）

// たたく 音の 数（タイで つないだ 音は 1つ）
function rhythmOnsets(bar) {
    let n = 0, tied = false;
    bar.flatMap(id => RHYTHM_CELLS[id].ev).forEach(e => { if (e[1] !== 'r' && !tied) n++; tied = e[3] === 'tie'; });
    return n;
}

function rhythmTicks(cells) {
    return cells.reduce((sum, id) => sum + RHYTHM_CELLS[id].ticks, 0);
}

// しょうせつの まえ はんぶん（はんぶんを こえない ところまでの セル）
function rhythmHead(bar, meter) {
    const half = Math.floor(meter.bar / 2 / meter.pulse) * meter.pulse;
    const head = [];
    let pos = 0;
    for (const id of bar) {
        if (pos + RHYTHM_CELLS[id].ticks > half) break;
        head.push(id);
        pos += RHYTHM_CELLS[id].ticks;
    }
    return head;
}

// head ＋ あいだ（cells から）＋ tail（セルの ならび）で 1しょうせつ（やすみは はんぶん まで）
function rhythmBuild(meter, cells, head, tail = []) {
    const from = rhythmTicks(head);
    const to = meter.bar - rhythmTicks(tail);
    if (to < from) return null;
    let pos = to;
    for (const id of tail) {
        if (!rhythmCellFits(id, pos, meter.bar, meter)) return null;
        pos += RHYTHM_CELLS[id].ticks;
    }
    const body = rhythmFill(cells, meter, from, to);
    if (!body) return null;
    const bar = [...head, ...body, ...tail];
    return rhythmRestTicks(bar) * 2 > meter.bar ? null : bar;
}

// おもみつきで 1つ えらぶ（[[もの, おもみ], …]）
function rhythmPickWeighted(list) {
    let x = Math.random() * list.reduce((sum, [, w]) => sum + w, 0);
    for (const [item, w] of list) { x -= w; if (x < 0) return item; }
    return list[list.length - 1][0];
}

// 4しょうせつめの おわり（さいごの 拍 ＋ その まえの 拍）
function rhythmEndingTail(def) {
    if (def.endRest) {
        const ends = RHYTHM_ENDING.filter(([id]) => id === 'q' || def.cells.includes(id));
        return [rhythmPickWeighted(ends), 'r'];
    }
    return def.endCell ? [def.endCell] : [];
}

// ためして よい ものを えらぶ（ok に あう ものが なければ さいごに できた もの）
function rhythmTry(make, ok, n = 40) {
    let last = null;
    for (let i = 0; i < n; i++) {
        const bar = make();
        if (!bar) continue;
        last = bar;
        if (ok(bar)) return bar;
    }
    return last;
}

function rhythmMakePhrase(def, offbeat) {
    const meter = rhythmMeter(def);
    const cells = def.cells;
    const has = list => list.filter(id => cells.includes(id));
    const r = offbeat ? Math.random() : 1;
    const offStart = r < RHYTHM_OFFBEAT && has(RHYTHM_OFF_START).length ? rhythmPick(has(RHYTHM_OFF_START)) : null;
    const startsOnBeat = bar => RHYTHM_CELLS[bar[0]].ev[0][1] !== 'r';

    // 1：はじまり
    const b1 = rhythmTry(() => rhythmBuild(meter, cells, offStart ? [offStart] : []), bar => offStart || startsOnBeat(bar));
    if (!b1) return null;
    // 2：つなぎ（さいごに ひと息）
    const breath = has(RHYTHM_BREATH).length ? has(RHYTHM_BREATH) : has(['q']);
    const b2 = rhythmTry(() => rhythmBuild(meter, cells, [], breath.length ? [rhythmPick(breath)] : []),
        bar => bar.join() !== b1.join() && startsOnBeat(bar));
    if (!b2) return null;
    // 3：もりあがり（1の まえ はんぶん ＋ 休符の ない セルで こまかく）
    const busy = cells.filter(id => RHYTHM_CELLS[id].ev.every(e => e[1] !== 'r'));
    const head1 = rhythmHead(b1, meter);
    const b3 = rhythmTry(() => rhythmBuild(meter, busy.length ? busy : cells, head1),
        bar => rhythmOnsets(bar) > rhythmOnsets(b1));
    if (!b3) return null;
    // 4：おわり（2の まえ はんぶん ＋ さいごの 拍は 休符、その まえは タン・ウタ・タカタン。6/8 は きまった セル）
    const differs = bar => bar.join() !== b2.join();
    let b4 = rhythmTry(() => rhythmBuild(meter, cells, rhythmHead(b2, meter), rhythmEndingTail(def)), differs);
    if (!b4 || !differs(b4)) b4 = rhythmTry(() => rhythmBuild(meter, cells, [], rhythmEndingTail(def)), differs) || b4; // まえ はんぶんを のこすと 2と おなじに なる とき
    if (!b4) return null;
    return [b1, b2, b3, b4];
}

// その セルだらけの もんだい（flood。シンコペーションの うごきを 体に 入れる）
//   さいごの しょうせつ いがいは その セルで うめる。さいごの しょうせつは その セル ＋ おわり（タン・ウン など）
const RHYTHM_FLOOD = 0.25; // ドロップを とった あとに セルだらけが 出る わりあい（はじめての うちは いつも）

function rhythmFloodBars(def) {
    const meter = rhythmMeter(def);
    const cell = RHYTHM_CELLS[def.flood];
    const fill = ticks => Array(Math.floor(ticks / cell.ticks)).fill(def.flood);
    const tail = def.endRest ? ['q', 'r'] : def.endCell ? [def.endCell] : [];
    const last = [...fill(meter.bar - rhythmTicks(tail)), ...tail];
    if (rhythmTicks(last) !== meter.bar) return null;
    return [...Array.from({ length: def.bars - 1 }, () => fill(meter.bar)), last];
}

// その レベルで セルだらけの もんだいに するか（はじめての うちは いつも、ドロップを とった あとは ときどき）
function rhythmUseFlood(def, hasCoins) {
    return !!def.flood && (!hasCoins || Math.random() < RHYTHM_FLOOD);
}

// レベル → しょうせつの ならび（required の セルは どこかに かならず 入れる）
//   offbeat：裏から はじまる・裏で おわる もんだいも 出す（4しょうせつの かたちの とき）
function rhythmMakeBars(def, cells = null, offbeat = false) {
    const d = cells ? { ...def, beat: false, cells, cards: false, required: [], endRest: false, endCell: null, phrase: false } : def;
    const shape = RHYTHM_SHAPE && !cells && !d.beat && !d.cards && !d.phrase && d.bars === 4;
    for (let tries = 0; shape && tries < 300; tries++) {
        const bars = rhythmMakePhrase(d, offbeat);
        if (!bars) continue;
        // required は おわり（4の さいご 2拍）・裏からの 入りの ほかで さがす（そこで みたすと その かたちばかり ふえるので）
        const b1 = RHYTHM_CELLS[bars[0][0]].ev[0][1] === 'r' ? bars[0].slice(1) : bars[0];
        const core = [...b1, ...bars[1], ...bars[2], ...(d.endRest ? bars[3].slice(0, -2) : bars[3])];
        if ((d.required || []).every(id => core.includes(id))) return bars;
    }
    for (let tries = 0; tries < 300; tries++) {
        const bars = [];
        for (let b = 0; b < d.bars; b++) {
            let bar = rhythmMakeBar(d, b, d.bars);
            // となりと 同じ しょうせつは なるべく さける
            for (let k = 0; k < 10 && !d.beat && bars.length && bar.join() === bars[bars.length - 1].join(); k++) bar = rhythmMakeBar(d, b, d.bars);
            bars.push(bar);
        }
        const all = bars.flat();
        if ((d.required || []).every(id => all.includes(id))) return bars;
    }
    return Array.from({ length: d.bars }, (_, b) => rhythmMakeBar({ ...d, required: [] }, b, d.bars));
}


// ---------- じかんの 地図・たたく ものの 一覧 ----------

// はじめの カウントの しょうせつの 数：2しょうせつ。2/4 は みじかいので 4しょうせつ（4/4 の 2しょうせつと おなじ 長さ）
const RHYTHM_COUNT_BARS = 2;

function rhythmCountBars(meter) {
    return meter.bar <= 24 ? RHYTHM_COUNT_BARS * 2 : RHYTHM_COUNT_BARS;
}

function rhythmTimeline(def, bars, backingBars = null) {
    const meter = rhythmMeter(def);
    const countBars = rhythmCountBars(meter);          // はじめの カウント（譜読みの 時間）
    const countTicks = countBars * meter.bar;
    const totalBars = countBars + bars.length;

    // 速度の 地図（しょうせつごと）
    const segs = [];
    let time = 0;
    for (let b = 0; b < totalBars; b++) {
        const body = b - countBars;
        const bpm = def.tempo ? def.tempo[Math.max(0, body)] : def.bpm;
        const spt = 60 / bpm / meter.pulse;
        segs.push({ tick: b * meter.bar, t: time, spt, bpm });
        time += meter.bar * spt;
    }
    const endTick = totalBars * meter.bar;
    const endT = time;
    const segAtTick = tick => { let s = segs[0]; for (const seg of segs) if (seg.tick <= tick) s = seg; return s; };
    const segAtTime = t => { let s = segs[0]; for (const seg of segs) if (seg.t <= t) s = seg; return s; };
    const timeOf = tick => { const s = segAtTick(tick); return s.t + (tick - s.tick) * s.spt; };
    const tickAt = t => { const s = segAtTime(t); return s.tick + (t - s.t) / s.spt; };

    // 音符・休符・★
    const events = [];
    bars.forEach((bar, bi) => {
        let tick = countTicks + bi * meter.bar;
        bar.forEach(id => {
            const cell = RHYTHM_CELLS[id];
            cell.ev.forEach(([ticks, kind, syl, tie]) => {
                events.push({ tick, ticks, kind, syl, tie: tie === 'tie', tuplet: cell.tuplet || 0, bar: bi, cell: id });
                tick += ticks;
            });
        });
    });

    // たたく もの（タイで つないだ 音は 1つ）・休符
    const targets = [];
    const rests = [];
    events.forEach((ev, i) => {
        if (ev.kind === 'r') { rests.push({ tick: ev.tick, ticks: ev.ticks, bar: ev.bar }); return; }
        if (ev.cont) return;
        const tg = { tick: ev.tick, ticks: ev.ticks, bar: ev.bar, els: [i], star: ev.kind === 's', result: null, len: null };
        let j = i;
        while (events[j].tie && events[j + 1]) {
            j++;
            events[j].cont = true;
            tg.ticks += events[j].ticks;
            tg.els.push(j);
        }
        tg.syl = ev.syl;
        tg.checkLen = !def.beat && !ev.tuplet && tg.ticks >= 6; // 長さを 見るのは 8ぶ いじょう（16ぶ・3れんぷは おした 時刻だけ）
        const next = events[j + 1];
        tg.restAfter = next && next.kind === 'r' ? next : null;
        targets.push(tg);
    });
    targets.forEach(tg => {
        tg.t = timeOf(tg.tick);
        tg.end = timeOf(tg.tick + tg.ticks);
        if (tg.restAfter) {
            tg.restT = timeOf(tg.restAfter.tick);
            tg.restEnd = timeOf(tg.restAfter.tick + tg.restAfter.ticks);
        }
    });
    rests.forEach(r => { r.t = timeOf(r.tick); r.end = timeOf(r.tick + r.ticks); });

    // メトロノーム（パルスごと）。こころの はく・つられないは、きえる ところが ある
    //   kind：'first' 1拍めの ピ・'beat' ほかの 拍の ト・'sub' 8ぶの うらの テ（subdivide の レベル）
    //   accent の レベル（ひょうし）は 1拍めが 'strong'（ピ ＋ ドン）
    const clicks = [];
    const step = def.subdivide ? 6 : meter.pulse;
    for (let tick = 0; tick < endTick; tick += step) {
        const body = Math.floor(tick / meter.bar) - countBars;
        if (body >= 0 && def.silent && def.silent.includes(body)) continue;
        if (body >= 0 && def.backing) continue;
        const kind = tick % meter.pulse !== 0 ? 'sub' : tick % meter.bar !== 0 ? 'beat' : def.accent ? 'strong' : 'first';
        clicks.push({ tick, t: timeOf(tick), kind });
    }

    // うしろで 鳴る リズム（つられない）
    const backing = [];
    (backingBars || []).forEach((bar, bi) => {
        let tick = countTicks + bi * meter.bar;
        bar.forEach(id => RHYTHM_CELLS[id].ev.forEach(([ticks, kind, syl]) => {
            if (kind === 'n') backing.push({ tick, ticks, syl, t: timeOf(tick), end: timeOf(tick + ticks) });
            tick += ticks;
        }));
    });

    return { meter, countBars, countTicks, endTick, endT, segs, timeOf, tickAt, events, targets, rests, clicks, backing };
}


// ---------- がくふ（4しょうせつ ぜんぶ 見せる。2しょうせつ × 2行） ----------
//   がくふは はじめから ぜんぶ 見えていて、拍ごとに たての せん（.rh-playhead）が 1つずつ すすむ
//   はじめの カウント（2しょうせつ）は がくふに 書かない。その あいだが 譜読みの 時間（数は たいこに 出す）

function rhythmPpt(def) {
    const fine = (def.cells || []).some(id => RHYTHM_CELLS[id].ev.some(e => e[0] < 6));
    return (fine ? RHYTHM_PX_FINE : RHYTHM_PX) / RHYTHM_TPQ;
}

// 1行の しょうせつの 数：4/4・3/4・6/8 は 2しょうせつ、2/4 は 4びょう ぶん（4しょうせつ）まで。
//   行の 数が きまったら、行ごとの 数を なるべく そろえる（2/4 の 6しょうせつは 3＋3）
function rhythmBarsPerRow(meter, bars) {
    let most = Math.max(2, Math.floor(RHYTHM_ROW_TICKS / meter.bar));
    // 8しょうせつ（つくる）は、よこながの 画面なら 4しょうせつ × 2行（たてに ながく なりすぎない ように）
    if (bars >= 8 && most === 2 && window.innerWidth > window.innerHeight) most = 4;
    const rows = Math.ceil(bars / most);
    return Math.ceil(bars / rows);
}

// がくふの ならび：pos(tick) → { x, row }（tick は カウントも ふくめた ティック）
//   end：その 行の おわりに ある ティック（しょうせつの せん・タイの おわり）は つぎの 行に しない
function rhythmLayout(def, tl, ppt) {
    const meter = tl.meter;
    const bars = (tl.endTick - tl.countTicks) / meter.bar;
    const perRow = rhythmBarsPerRow(meter, bars);
    const rows = Math.ceil(bars / perRow);
    const rowTicks = perRow * meter.bar;
    const width = RHYTHM_LEFT + rowTicks * ppt + RHYTHM_RIGHT;
    const pos = (tick, end = false) => {
        const body = tick - tl.countTicks;
        let row = Math.max(0, Math.min(rows - 1, Math.floor(body / rowTicks)));
        if (end && row > 0 && body === row * rowTicks) row--;
        return { x: RHYTHM_LEFT + (body - row * rowTicks) * ppt, row };
    };
    return { perRow, rows, rowTicks, width, height: rows * RHYTHM_ROW_H, pos };
}

function rhythmStarPath(x, y, r) {
    const pts = [];
    for (let k = 0; k < 10; k++) {
        const a = -Math.PI / 2 + k * Math.PI / 5;
        const rr = k % 2 === 0 ? r : r * 0.45;
        pts.push(`${(x + rr * Math.cos(a)).toFixed(1)},${(y + rr * Math.sin(a)).toFixed(1)}`);
    }
    return `M ${pts.join(' L ')} Z`;
}

// 休符の かたち
function rhythmRestSVG(x, ticks) {
    if (ticks >= 24) return `<rect class="rh-rest-fill" x="${x - 12}" y="71" width="24" height="9"/>`;
    if (ticks >= 12) return `<path class="rh-rest" d="M ${x - 3},48 L ${x + 7},62 L ${x - 3},74 L ${x + 7},88 C ${x - 6},84 ${x - 8},94 ${x},100"/>`;
    const eighth = `<path class="rh-rest" d="M ${x - 4},64 Q ${x + 2},71 ${x + 8},62 L ${x},98"/><circle class="rh-rest-fill" cx="${x - 3}" cy="63" r="4"/>`;
    if (ticks >= 6) return eighth;
    return `<path class="rh-rest" d="M ${x - 2},56 Q ${x + 4},63 ${x + 10},54 L ${x - 2},104 M ${x - 6},74 Q ${x},81 ${x + 6},72"/>`
        + `<circle class="rh-rest-fill" cx="${x - 1}" cy="55" r="4"/><circle class="rh-rest-fill" cx="${x - 5}" cy="73" r="4"/>`;
}

// 1行の たての ならび：いちばん 上に 拍の 点（RHYTHM_TOP の 中）、その下に がくふ、いちばん 下に よみがな
const RHYTHM_TOP = 26;
const RHYTHM_ROW_H = 192;    // 1行の 高さ
const RHYTHM_ROW_TICKS = 96; // 1行の ながさの めやす（4/4 の 2しょうせつ）
const RHYTHM_LEFT = 60;      // 行の はじめの 音符の x（ひょうしの ぶん）
const RHYTHM_RIGHT = 20;
const RHYTHM_MAX_VH = 44;    // がくふの 高さは 画面の 44% まで（下に ボタン・たいこ）

function rhythmScoreSVG(def, tl, ppt) {
    const L = rhythmLayout(def, tl, ppt);
    const meter = tl.meter;
    const rows = Array.from({ length: L.rows }, () => ({ top: [], parts: [] })); // top：拍の 点の 段・parts：がくふ（RHYTHM_TOP だけ 下げる）
    const X = (tick, end) => L.pos(tick, end).x;
    const R = (tick, end) => rows[L.pos(tick, end).row].parts;
    const window = meter.pulse === 18 ? 18 : 12; // 連こうを つなぐ まとまり（1拍）

    rows.forEach((row, r) => {
        const last = r === L.rows - 1 ? tl.endTick - tl.countTicks - r * L.rowTicks : L.rowTicks;
        row.parts.push(`<line class="rh-line" x1="0" y1="80" x2="${RHYTHM_LEFT + last * ppt - RHYTHM_BARLINE_GAP}" y2="80"/>`);
    });
    // ひょうし（はじめの 行だけ）
    rows[0].parts.push(`<text class="rh-meter" x="24" y="72" text-anchor="middle">${meter.top}</text><text class="rh-meter" x="24" y="100" text-anchor="middle">${meter.bottom}</text>`);
    // 拍の 点（がくふの 上。しょうせつの はじめは 大きく）
    for (let tick = tl.countTicks; tick < tl.endTick; tick += meter.pulse) {
        const accent = tick % meter.bar === 0;
        rows[L.pos(tick).row].top.push(`<circle class="rh-tick${accent ? ' accent' : ''}" cx="${X(tick)}" cy="13" r="${accent ? 6 : 4}"/>`);
    }
    // しょうせつの せん（行の はじめには ひかない）・速度
    let lastBpm = null;
    tl.segs.forEach(seg => {
        if (seg.tick < tl.countTicks) return;
        const p = L.pos(seg.tick, true);
        const x = p.x - RHYTHM_BARLINE_GAP;
        if (seg.tick > tl.countTicks) rows[p.row].parts.push(`<line class="rh-barline" x1="${x}" y1="40" x2="${x}" y2="120"/>`);
        if (def.tempo && seg.bpm !== lastBpm) rows[L.pos(seg.tick).row].top.push(`<text class="rh-tempo" x="${X(seg.tick) + 12}" y="20">♩=${seg.bpm}</text>`);
        lastBpm = seg.bpm;
    });
    const endX = X(tl.endTick, true) - RHYTHM_BARLINE_GAP;
    R(tl.endTick, true).push(`<line class="rh-barline end" x1="${endX}" y1="40" x2="${endX}" y2="120"/>`);

    // こころの はく：きえる しょうせつ（行ごとに まとめて 1つ）
    (def.silent || []).forEach(b => {
        const tick = tl.countTicks + b * meter.bar;
        if (def.silent.includes(b - 1) && L.pos(tick - meter.bar).row === L.pos(tick).row) return;
        let n = 1;
        while (def.silent.includes(b + n) && L.pos(tick + n * meter.bar).row === L.pos(tick).row) n++;
        const x1 = X(tick) - RHYTHM_BARLINE_GAP;
        const w = n * meter.bar * ppt;
        R(tick).push(`<rect class="rh-silent" x="${x1}" y="34" width="${w}" height="100" rx="14"/>`);
        R(tick).push(`<text class="rh-silent-text" x="${x1 + w / 2}" y="28" text-anchor="middle">こころで かぞえよう</text>`);
    });

    // たての せん（いまの 拍。音符の うしろ。rhythmPlaceHead で うごかす）
    rows[0].parts.push(`<g class="rh-playhead wait" transform="translate(${RHYTHM_LEFT} 0)"><rect class="rh-playhead-bar" x="-4" y="-${RHYTHM_TOP - 2}" width="8" height="${RHYTHM_ROW_H - 10}" rx="4"/></g>`);

    // 長さの ゲージ（おしている あいだ うまっていく。75% で OK、いっぱいで ぴったり）
    tl.targets.forEach((tg, n) => {
        if (!tg.checkLen || (RHYTHM_GAUGE_BARS !== null && tg.bar >= RHYTHM_GAUGE_BARS)) return;
        const x1 = X(tg.tick) - 4;
        const w = Math.max(8, X(tg.tick + tg.ticks, true) - X(tg.tick) - 6);
        R(tg.tick).push(`<rect class="rh-band" x="${x1}" y="102" width="${w}" height="9" rx="4.5"/>`);
        R(tg.tick).push(`<rect class="rh-fill" data-f="${n}" data-w="${w}" x="${x1}" y="102" width="0" height="9" rx="4.5"/>`);
    });

    // 連こう（8ぶ・16ぶ・3れんぷを 1拍ずつ つなぐ）
    //   1拍の まんなかに ある 16ぶきゅうふ（タ カ ウ カ・タ ウ タ カ など）は、こえて つなぐ（ほんものの がくふと おなじ。休符は 連こうの 下）
    const evTarget = new Map();
    tl.targets.forEach((tg, n) => tg.els.forEach(i => evTarget.set(i, n)));
    const sameBeat = (a, b) => Math.floor(a.tick / window) === Math.floor(b.tick / window);
    const bridged = i => {
        const ev = tl.events[i];
        if (ev.kind !== 'r' || ev.ticks > 3) return false;
        const before = tl.events[i - 1];
        const after = tl.events.slice(i + 1).find(e => e.kind !== 'r' || e.ticks > 3);
        const beamable = e => e && e.kind === 'n' && e.ticks < 12;
        return beamable(before) && beamable(after) && sameBeat(before, ev) && sameBeat(after, ev);
    };
    const groups = [];
    let group = [];
    tl.events.forEach((ev, i) => {
        if (group.length && bridged(i)) return; // まんなかの 16ぶきゅうふ：グループを きらない
        const beamable = ev.kind === 'n' && ev.ticks < 12;
        const prev = group.length ? tl.events[group[group.length - 1]] : null;
        if (!beamable || (prev && !sameBeat(prev, ev))) {
            if (group.length) groups.push(group);
            group = [];
        }
        if (beamable) group.push(i);
    });
    if (group.length) groups.push(group);
    const beamed = new Set(groups.filter(g => g.length > 1).flat());

    // 音符・★・休符
    let restIndex = 0;
    tl.events.forEach((ev, i) => {
        const x = X(ev.tick);
        const parts = R(ev.tick);
        if (ev.kind === 'r') {
            parts.push(`<g class="rh-restmark" data-r="${restIndex++}">${rhythmRestSVG(x, ev.ticks)}</g>`);
        } else if (ev.kind === 's') {
            const bar = ev.bar;
            const hide = (def.silent || []).includes(bar) ? ' rh-hide' : '';
            parts.push(`<g class="rh-note rh-star-note${hide}" data-n="${evTarget.get(i)}"><path class="rh-star" d="${rhythmStarPath(x, 80, 19)}"/></g>`);
        } else {
            const hollow = ev.ticks >= 24 ? ' hollow' : '';
            let g = `<g class="rh-note${hollow}" data-n="${evTarget.get(i)}"><ellipse class="rh-head" cx="${x}" cy="80" rx="11" ry="8" transform="rotate(-22 ${x} 80)"/>`;
            g += `<line class="rh-stem" x1="${x + 10}" y1="77" x2="${x + 10}" y2="26"/>`;
            if ([9, 18, 36].includes(ev.ticks)) g += `<circle class="rh-dot" cx="${x + 19}" cy="76" r="3.5"/>`;
            if (ev.ticks < 12 && !beamed.has(i)) {
                const flags = ev.ticks <= 3 ? 2 : 1;
                for (let k = 0; k < flags; k++) g += `<path class="rh-flag" d="M ${x + 10},${26 + k * 11} q 15,9 9,28"/>`;
            }
            parts.push(g + '</g>');
        }
        // タイ（セルの 中なので おなじ 行）
        if (ev.tie && tl.events[i + 1]) {
            const x2 = X(tl.events[i + 1].tick);
            parts.push(`<path class="rh-tie" d="M ${x + 6},92 Q ${(x + x2) / 2},106 ${x2 - 6},92"/>`);
        }
        // ことば（★は 1・2・3・4。よみがなは rh-kana：はじめの 1しょうせつ いがいは rh-later。タイの うしろの 音は 書かない）
        if (ev.kind !== 's' && i > 0 && tl.events[i - 1].tie) return;
        const syl = ev.kind === 's' ? String((ev.tick % meter.bar) / meter.pulse + 1) : ev.syl;
        const cls = ev.kind === 's'
            ? `rh-syllable${(def.silent || []).includes(ev.bar) ? ' rh-hide' : ''}`
            : `rh-syllable rh-kana${ev.kind === 'r' ? ' rest' : ''}${ev.bar >= RHYTHM_SYL_FIRST_BARS ? ' rh-later' : ''}`;
        syl.split('|').forEach((s, k) => {
            const sx = X(ev.tick + k * RHYTHM_TPQ);
            parts.push(`<text class="${cls}" x="${sx}" y="152" text-anchor="middle">${s}</text>`);
        });
    });
    groups.filter(g => g.length > 1).forEach(g => {
        const evs = g.map(i => tl.events[i]);
        const xs = evs.map(ev => X(ev.tick) + 10);
        const parts = R(evs[0].tick);
        parts.push(`<rect class="rh-beam" x="${xs[0] - 1.5}" y="23" width="${xs[xs.length - 1] - xs[0] + 3}" height="7"/>`);
        // 2本めの 連こう（16ぶ）：となりあう（あいだに 休符の ない）16ぶ どうしだけ つなぐ。ひとりの 16ぶは みじかい はた
        const touch = (a, b) => a && b && a.ticks <= 3 && b.ticks <= 3 && a.tick + a.ticks === b.tick;
        evs.forEach((ev, k) => {
            if (ev.ticks > 3) return;
            const next = evs[k + 1];
            const prev = evs[k - 1];
            if (touch(ev, next)) {
                parts.push(`<rect class="rh-beam" x="${xs[k] - 1.5}" y="34" width="${xs[k + 1] - xs[k] + 3}" height="6"/>`);
            } else if (!touch(prev, ev)) {
                const toLeft = !!prev;
                parts.push(`<rect class="rh-beam" x="${toLeft ? xs[k] - 13 : xs[k] - 1.5}" y="34" width="14.5" height="6"/>`);
            }
        });
        if (evs[0].tuplet) parts.push(`<text class="rh-tuplet" x="${(xs[0] + xs[xs.length - 1]) / 2}" y="16" text-anchor="middle">3</text>`);
    });

    // うしろで 鳴る リズム（つられない。小さく うすく）
    tl.backing.forEach(bk => {
        const x = X(bk.tick);
        R(bk.tick).push(`<circle class="rh-ghost" cx="${x}" cy="38" r="6"/><text class="rh-ghost-syl" x="${x}" y="22" text-anchor="middle">${bk.syl}</text>`);
    });

    const body = rows.map((row, r) => `<g class="rh-row" transform="translate(0 ${r * RHYTHM_ROW_H})">${row.top.join('')}`
        + `<g transform="translate(0 ${RHYTHM_TOP})">${row.parts.join('')}</g></g>`).join('');
    // はばに 合わせて ちぢむ（大きく するのは 1.15ばい まで。高さは 画面の RHYTHM_MAX_VH まで）
    const maxW = `min(${Math.round(L.width * 1.15)}px, ${(RHYTHM_MAX_VH * L.width / L.height).toFixed(2)}vh)`;
    return `<svg class="rh-score" width="${L.width}" height="${L.height}" viewBox="0 0 ${L.width} ${L.height}" style="max-width: ${maxW}">${body}</svg>`;
}


// ---------- レベルの開始 ----------

function rhythmStartLevel(level) {
    rhythmStopLevel();
    problemState.level = level;
    problemState.isWeakChallenge = false;
    problemState.isSpecialCourse = false;
    problemState.mistakeCount = 0;
    problemState.levelMistakes = 0;
    problemState.mistakes = [];
    const base = rhythmLevelDef();
    // ずれが あった あとは おなじ もんだい（rhythm.next。はやさも おなじ）
    const same = rhythm.next && rhythm.next.level === level ? rhythm.next : null;
    const bpm = same ? same.bpm : rhythmPickTempo(level);
    const def = base.tempos ? { ...base, bpm } : base; // えらんだ はやさで
    clearCoinsOnDOM(); // はやさを かえて やりなおす ときも、右上の ドロップを 2じゅうに しない
    restoreCoins(level);
    // つくる：まだ できて いなければ カードを ならべる 画面（rhythmShowMaker）
    const made = def.make && !same && rhythm.made && rhythm.made.level === level ? rhythm.made : null;
    if (def.make && !same && !made) {
        rhythmShowMaker(level);
        return;
    }
    document.getElementById('rhythmScreen').classList.remove('making');

    const hasCoins = TamaStore.getCoins(level).length > 0;
    const flood = same ? !!same.flood : rhythmUseFlood(def, hasCoins);
    const bars = same ? same.bars : made ? made.bars : (flood && rhythmFloodBars(def)) || rhythmMakeBars(def, null, hasCoins);
    const backingBars = same ? same.backingBars : def.backing ? rhythmMakeBars({ ...def, bars: def.bars }, def.backing) : null;
    const tl = rhythmTimeline(def, bars, backingBars);
    const ppt = rhythmPpt(def);
    const layout = rhythmLayout(def, tl, ppt);
    rhythm.run = {
        def,
        bars,
        backingBars,
        tl,
        ppt,
        layout,
        phase: 'ready',   // ready（えらぶ）・demo（おてほん）・play（おす）・done
        start: 0,         // はじめの カウントの 1 の 音の時計の 時刻
        bus: null,
        taps: [],         // ちょうせい：おした ずれ
        held: null,       // いま おしつづけている 音符
        pressing: false,  // いま おしている か
        barDone: new Set(),
        barFlags: new Set(), // ミス・もう少し！・おしい！ が あった しょうせつ
        counts: { short: 0, late: 0, presses: 0 }, // presses：カウントの あとに おした かず
        bpm,
        flood,            // セルだらけの もんだい（シンコペーション だらけ など）
    };
    problemState.patterns = bars;

    document.getElementById('rhythmLane').innerHTML = rhythmScoreSVG(def, tl, ppt);
    rhythmMakeCountDots(tl);
    document.getElementById('rhythmSylToggle').style.display = def.beat ? 'none' : '';
    document.getElementById('rhythmPopup').className = 'rhythm-popup'; // まえの キラッを 消す（画面を 出しなおすと アニメが また はじまる）
    rhythmApplySyllables();
    rhythmMeasureStage();
    document.getElementById('rhythmHint').textContent = def.hint || '';
    rhythmPadLabel();
    rhythmShowTempos();
    rhythmShowReady();
    rhythmBindInput();
}

// はやさの えらびかた（おてほん・スタートの 上。スタンプ つき）
function rhythmShowTempos() {
    const run = rhythm.run;
    const level = problemState.level;
    const def = rhythmLevelDef();
    const box = document.getElementById('rhythmTempos');
    box.innerHTML = '';
    box.classList.toggle('none', !def.tempos);
    if (!def.tempos) return;
    const random = rhythmTempoRandom(level);
    const choice = rhythm.tempoChoice[level];
    const got = rhythmStamps(level);
    const label = document.createElement('span');
    label.className = 'rhythm-tempos-label';
    label.textContent = 'はやさ';
    box.appendChild(label);
    const add = (value, html, on, disabled) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'rhythm-tempo';
        button.dataset.bpm = value;
        button.classList.toggle('on', on);
        button.disabled = disabled;
        button.innerHTML = html;
        button.addEventListener('click', () => {
            rhythm.tempoChoice[level] = value === 'random' ? 'random' : Number(value);
            rhythm.next = null; // はやさを かえたら あたらしい もんだい
            button.blur(); // スペースキーで また おされないように（スペースは「おす」）
            rhythmStartLevel(level);
        });
        box.appendChild(button);
    };
    // ぜんぶ スタンプを もらったら「おまかせ」（ランダム）も。さいしょは おまかせ
    const auto = random && typeof choice !== 'number';
    if (random) add('random', 'おまかせ', auto, false);
    def.tempos.forEach(bpm => {
        const open = rhythmTempoOpen(level, bpm);
        const stamp = `<span class="rhythm-stamp">${got.includes(bpm) ? '✓' : ''}</span>`;
        add(bpm, `${open ? '' : '🔒 '}${rhythmTempoName(def, bpm)}${stamp}`, !auto && bpm === run.bpm, !open);
    });
    if (auto) box.querySelectorAll('.rhythm-tempo').forEach(b => b.classList.toggle('now', Number(b.dataset.bpm) === run.bpm));
}

// よみがなの 出しかた（右上の きりかえ。おぼえておく）
function rhythmSyllableMode() {
    const mode = TamaStore.readJSON(RHYTHM_SYL_KEY, 'none');
    if (mode === 'first2') return 'first'; // まえの 版（はじめの 2しょうせつ）で えらんでいた とき
    return ['first', 'all', 'none'].includes(mode) ? mode : 'none';
}

function rhythmApplySyllables() {
    const mode = rhythmSyllableMode();
    const lane = document.getElementById('rhythmLane');
    ['first', 'all', 'none'].forEach(m => lane.classList.toggle(`syl-${m}`, m === mode));
    document.querySelectorAll('#rhythmSylToggle [data-syl]').forEach(b => {
        b.classList.toggle('on', b.dataset.syl === mode);
        b.setAttribute('aria-pressed', b.dataset.syl === mode ? 'true' : 'false');
    });
}

function rhythmShowReady(note = '') {
    const run = rhythm.run;
    run.phase = 'ready';
    rhythmPlaceHead(-1);
    rhythmPadLabel();
    rhythmLightCountDots(0);
    document.getElementById('rhythmScreen').classList.remove('running');
    document.getElementById('rhythmStartButtons').style.display = '';
    document.getElementById('rhythmTempos').style.display = '';
    document.getElementById('rhythmDemo').style.display = run.def.calibrate ? 'none' : '';
    document.getElementById('rhythmRemake').style.display = run.def.make ? '' : 'none';
    const muted = TamaSound.muted ? '（おと が「なし」に なっているよ。おんがくのへやで「あり」に してね）' : '';
    const first = run.def.make ? 'できた！ おてほんを きいてから、スタート！'
        : run.def.calibrate
        ? 'ピッ に 合わせて、どこでも いいから ★を おしてね'
        : run.def.beat ? 'おてほんを きいてから、スタート！ ★は ポンと おすだけ' : 'おてほんを きいてから、スタート！ 音符は のばして おしてね';
    const flood = run.flood && run.def.floodNote; // セルだらけの もんだいは その ことば
    document.getElementById('rhythmMessage').textContent = (note || flood || first) + muted;
    const tempo = run.def.tempo ? `♩=${run.def.tempo[0]}〜${Math.max(...run.def.tempo)}` : run.def.meter === '6/8' ? `♩.=${run.def.bpm}` : `♩=${run.def.bpm}`;
    document.getElementById('rhythmInfo').textContent = `${tempo}・${run.def.meter || '4/4'}・${run.bars.length}しょうせつ`;
}

// もういちど：ずれが あった あとは おなじ もんだい、ぜんぶ ぴったりの あとは つぎの もんだい（rhythm.next）
function rhythmRetryLevel() {
    document.getElementById('completionModal').style.display = 'none';
    document.getElementById('mistakeModal').style.display = 'none';
    clearCoinsOnDOM();
    rhythmStartLevel(problemState.level);
}

function rhythmStopLevel() {
    const retry = document.querySelector('#completionModal button[onclick="retryLevel()"]');
    if (retry) retry.textContent = 'もういちどちょうせん'; // ほかの モードの ために もとに もどす
    cancelAnimationFrame(rhythm.raf);
    rhythmStopTone();
    rhythm.press = null;
    const run = rhythm.run;
    if (run && run.bus) run.bus.disconnect();
    rhythm.run = null;
    rhythmMakeDragEnd();
    document.getElementById('rhythmScreen').classList.remove('making');
}


// ---------- つくる（段5。⑥ つくる の レベル：def.make） ----------
//   カードを ドラッグ＆ドロップ（または タップ）で ならべて リズムを つくり、できたら いつもの ように おてほん・スタート
//   make.sizes：カードの しょうせつの 数（[1] ＝ 1しょうせつの カードで 4しょうせつ、[2, 1] ＝ 2しょうせつ＋1しょうせつ で 8しょうせつ。じゆうに ならべる）
//   手札は 6まい（なんど つかっても よい）。タイ・ふてんの カードを かならず 1まいずつ 入れる。「おまかせ」で じどうで ならべる
//   カードの 中身は まえの レベル（RHYTHM_MAKE_FROM）の つくりかたで 1しょうせつずつ つくる（16ぶ・3れんぷ・ほかの ひょうしは つかわない）
const RHYTHM_MAKE_HAND = 6;
const RHYTHM_MAKE_FROM = [5, 6, 7, 8, 9, 12, 13];  // カードの もとに する レベル（タン・ウン〜シンコペーション・タイ・ふてん）
const RHYTHM_MAKE_MUST = [12, 13];                 // かならず 入れる（タイ・ふてん）
const RHYTHM_MAKE_DRAG = 6;                        // これだけ うごかしたら ドラッグ（それより すくないと タップ）

// カード 1まい（size しょうせつ）を from の レベルの つくりかたで。その レベルらしい セル（required）を 入れる
function rhythmMakeCard(from, size) {
    const src = MODES.rhythm.levels[from - 1];
    let bars = null;
    for (let tries = 0; tries < 40; tries++) {
        bars = Array.from({ length: size }, (_, b) => rhythmMakeBar(src, size === 1 ? 0 : b, size === 1 ? 2 : size));
        if (!src.required || src.required.some(id => bars.flat().includes(id))) break;
    }
    return { from, size, bars };
}

// 手札：sizes の カードを まぜて 6まい。タイ・ふてんを かならず 入れて、おなじ カードは さける
function rhythmMakeHand(def) {
    const sizes = def.make.sizes;
    const count = sizes.map((_, i) => Math.floor(RHYTHM_MAKE_HAND / sizes.length) + (i < RHYTHM_MAKE_HAND % sizes.length ? 1 : 0));
    const plan = sizes.flatMap((size, i) => Array(count[i]).fill(size));
    const others = RHYTHM_MAKE_FROM.filter(l => !RHYTHM_MAKE_MUST.includes(l)).sort(() => Math.random() - 0.5);
    const froms = [...RHYTHM_MAKE_MUST, ...others];
    while (froms.length < plan.length) froms.push(rhythmPick(RHYTHM_MAKE_FROM));
    // タイ・ふてんは 1しょうせつの カードにも 2しょうせつの カードにも なりうる ように まぜる
    const order = froms.slice(0, plan.length).sort(() => Math.random() - 0.5);
    const seen = new Set();
    return plan.map((size, i) => {
        let card = rhythmMakeCard(order[i], size);
        for (let k = 0; k < 10 && seen.has(JSON.stringify(card.bars)); k++) card = rhythmMakeCard(order[i], size);
        seen.add(JSON.stringify(card.bars));
        return { ...card, id: i };
    });
}

// カードの がくふ（ひょうし・拍の 点・たての せんは 出さない）
function rhythmCardSVG(def, bars) {
    const tl = rhythmTimeline({ ...def, bars: bars.length }, bars);
    return rhythmScoreSVG(def, tl, rhythmPpt(def));
}

function rhythmMakeTotal(def) {
    return def.bars;
}

// どの しょうせつに どの カードが あるか（null は あき）
function rhythmMakeCells(maker, total) {
    const cells = Array(total).fill(null);
    maker.placed.forEach(p => { for (let k = 0; k < p.card.size; k++) cells[p.start + k] = p; });
    return cells;
}

// カードを start に おく（はみだす ときは おけない）。かさなる カードは どける
function rhythmMakePlace(card, start, moving = null) {
    const maker = rhythm.maker;
    const total = rhythmMakeTotal(rhythmLevelDef());
    if (start < 0 || start + card.size > total) return false;
    if (moving) maker.placed = maker.placed.filter(p => p !== moving);
    maker.placed = maker.placed.filter(p => p.start + p.card.size <= start || p.start >= start + card.size);
    maker.placed.push({ start, card });
    maker.placed.sort((a, b) => a.start - b.start);
    return true;
}

// size しょうせつ ぶん あいている はじめの ところ（なければ -1）
function rhythmMakeFreeAt(size) {
    const total = rhythmMakeTotal(rhythmLevelDef());
    const cells = rhythmMakeCells(rhythm.maker, total);
    for (let start = 0; start + size <= total; start++) {
        if (cells.slice(start, start + size).every(c => !c)) return start;
    }
    return -1;
}

function rhythmShowMaker(level) {
    const def = MODES.rhythm.levels[level - 1];
    if (!rhythm.maker || rhythm.maker.level !== level) rhythm.maker = { level, hand: rhythmMakeHand(def), placed: [] };
    document.getElementById('rhythmScreen').classList.add('making');
    document.getElementById('rhythmScreen').classList.remove('running');
    document.getElementById('rhythmInfo').textContent = `つくる・${def.meter || '4/4'}・${def.bars}しょうせつ`;
    rhythmRenderMaker();
}

// ならべる ところ（しょうせつの わく）と 手札を かく
function rhythmRenderMaker() {
    const maker = rhythm.maker;
    const def = rhythmLevelDef();
    const total = rhythmMakeTotal(def);
    const cells = rhythmMakeCells(maker, total);
    const perRow = window.innerWidth > window.innerHeight ? 4 : 2;
    const box = document.getElementById('rhythmMake');
    box.style.setProperty('--rm-per-row', perRow);
    const cardHTML = (card, attrs, cls = '') => `<div class="rm-card${cls}" style="--rm-size: ${card.size}" ${attrs}>`
        + `<span class="rm-size">${card.size}しょうせつ</span>${rhythmCardSVG(def, card.bars)}</div>`;
    let slots = '';
    for (let i = 0; i < total;) {
        const p = cells[i];
        if (p && p.start === i) {
            slots += cardHTML(p.card, `data-slot="${i}" data-placed="${i}"`, ' placed');
            i += p.card.size;
        } else {
            slots += `<div class="rm-slot" data-slot="${i}"><span>${i + 1}</span></div>`;
            i++;
        }
    }
    document.getElementById('rhythmMakeSlots').innerHTML = slots;
    document.getElementById('rhythmMakeHand').innerHTML = maker.hand.map(card => cardHTML(card, `data-card="${card.id}"`)).join('');
    const left = cells.filter(c => !c).length;
    const mixed = def.make.sizes.length > 1;
    document.getElementById('rhythmMakeMessage').textContent = left
        ? `カードを ならべて リズムを つくろう（${mixed ? 'すきな ところに ' : ''}あと ${left}しょうせつ）`
        : 'できた！ 「できた」を おしてね';
    document.getElementById('rhythmMakeDone').disabled = left > 0;
}

// おまかせ：あいている ところを うめる（ぜんぶ うまって いたら はじめから ならべなおす）
function rhythmMakeAuto() {
    const maker = rhythm.maker;
    if (!maker) return;
    const total = rhythmMakeTotal(rhythmLevelDef());
    if (rhythmMakeCells(maker, total).every(c => c)) maker.placed = [];
    for (let start = 0; start < total;) {
        const cells = rhythmMakeCells(maker, total);
        if (cells[start]) { start += 1; continue; }
        let room = 0;
        while (start + room < total && !cells[start + room]) room++;
        const fits = maker.hand.filter(card => card.size <= room);
        if (!fits.length) { start += 1; continue; }
        const card = rhythmPick(fits);
        rhythmMakePlace(card, start);
        start += card.size;
    }
    rhythmRenderMaker();
}

// できた：カードを つないで いつもの 画面へ
function rhythmMakeDone() {
    const maker = rhythm.maker;
    const total = rhythmMakeTotal(rhythmLevelDef());
    if (!maker || rhythmMakeCells(maker, total).some(c => !c)) return;
    rhythm.made = { level: maker.level, bars: maker.placed.flatMap(p => p.card.bars) };
    rhythmStartLevel(maker.level);
}

// ドラッグ：手札から わくへ・わくから わくへ（わくの そとに おとすと とる）。うごかさずに はなすと タップ
function rhythmMakePointerDown(event) {
    const el = event.target.closest('.rm-card');
    if (!el || !rhythm.maker || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    const maker = rhythm.maker;
    const placed = el.dataset.placed != null ? maker.placed.find(p => p.start === Number(el.dataset.placed)) : null;
    const card = placed ? placed.card : maker.hand.find(c => c.id === Number(el.dataset.card));
    rhythm.drag = { el, card, placed, x: event.clientX, y: event.clientY, ghost: null, pointerId: event.pointerId };
    document.addEventListener('pointermove', rhythmMakePointerMove);
    document.addEventListener('pointerup', rhythmMakePointerUp);
    document.addEventListener('pointercancel', rhythmMakeDragEnd);
}

function rhythmMakePointerMove(event) {
    const drag = rhythm.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!drag.ghost) {
        if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < RHYTHM_MAKE_DRAG) return;
        const rect = drag.el.getBoundingClientRect();
        drag.ghost = drag.el.cloneNode(true);
        drag.ghost.classList.add('rm-ghost');
        drag.ghost.style.width = `${rect.width}px`;
        drag.dx = drag.x - rect.left;
        drag.dy = drag.y - rect.top;
        document.body.appendChild(drag.ghost);
        drag.el.classList.add('rm-lifted');
    }
    drag.ghost.style.left = `${event.clientX - drag.dx}px`;
    drag.ghost.style.top = `${event.clientY - drag.dy}px`;
    document.querySelectorAll('#rhythmMakeSlots .rm-over').forEach(e => e.classList.remove('rm-over'));
    const target = rhythmMakeTargetAt(event.clientX, event.clientY);
    if (target) target.classList.add('rm-over');
}

function rhythmMakeTargetAt(x, y) {
    const el = document.elementFromPoint(x, y);
    return el ? el.closest('#rhythmMakeSlots [data-slot]') : null;
}

function rhythmMakePointerUp(event) {
    const drag = rhythm.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (drag.ghost) {
        const target = rhythmMakeTargetAt(event.clientX, event.clientY);
        if (target) {
            if (!rhythmMakePlace(drag.card, Number(target.dataset.slot), drag.placed)) rhythmMakeNope('そこには はいらないよ');
        } else if (drag.placed) {
            rhythm.maker.placed = rhythm.maker.placed.filter(p => p !== drag.placed); // そとに おとすと とる
        }
    } else if (drag.placed) {
        rhythm.maker.placed = rhythm.maker.placed.filter(p => p !== drag.placed); // ならべた カードを タップ：とる
    } else {
        const start = rhythmMakeFreeAt(drag.card.size); // 手札を タップ：あいている はじめの ところへ
        if (start < 0 || !rhythmMakePlace(drag.card, start)) rhythmMakeNope('あいている ところが ないよ');
    }
    rhythmMakeDragEnd();
    rhythmRenderMaker();
}

function rhythmMakeDragEnd() {
    const drag = rhythm.drag;
    rhythm.drag = null;
    document.removeEventListener('pointermove', rhythmMakePointerMove);
    document.removeEventListener('pointerup', rhythmMakePointerUp);
    document.removeEventListener('pointercancel', rhythmMakeDragEnd);
    if (!drag) return;
    if (drag.ghost) drag.ghost.remove();
    drag.el.classList.remove('rm-lifted');
}

function rhythmMakeNope(text) {
    const box = document.getElementById('rhythmMakeSlots');
    box.classList.remove('rm-nope');
    void box.offsetWidth;
    box.classList.add('rm-nope');
    setTimeout(() => { if (rhythm.maker) document.getElementById('rhythmMakeMessage').textContent = text; }, 0);
}


// ---------- ならす（おてほん・スタート） ----------

// メトロノーム・おてほん・うしろの リズムを まとめて 予約して、帯を 流しはじめる
function rhythmBegin(phase) {
    const run = rhythm.run;
    if (!run || run.phase !== 'ready') return;
    TamaSound.unlock();
    run.phase = phase;
    run.held = null;
    run.barDone = new Set();
    run.barFlags = new Set();
    run.counts = { short: 0, late: 0, presses: 0 };
    run.taps = [];
    run.tl.targets.forEach(tg => { tg.result = null; tg.len = null; tg.full = false; tg.gauge = 0; });
    document.querySelectorAll('#rhythmLane .rh-note, #rhythmLane .rh-restmark').forEach(n => n.classList.remove('perfect', 'good', 'miss', 'short', 'late'));
    document.querySelectorAll('#rhythmLane .rh-fill').forEach(f => { f.setAttribute('width', 0); f.classList.remove('pass', 'full'); });
    run.tl.rests.forEach(r => { r.missed = false; r.invaded = false; });
    document.getElementById('rhythmStartButtons').style.display = 'none';
    document.getElementById('rhythmTempos').style.display = 'none';
    document.getElementById('rhythmScreen').classList.add('running'); // たいこを ボタンの ところまで 上げる
    document.getElementById('rhythmMessage').textContent = phase === 'demo' ? 'おてほん。きいてね' : '';

    run.start = TamaSound.now() + 0.6;
    run.bus = TamaSound.bus();
    run.tl.clicks.forEach(c => TamaSound.click(run.start + c.t, c.kind, run.bus));
    run.tl.backing.forEach(bk => TamaSound.tone(run.start + bk.t, (bk.end - bk.t) * 0.85, run.bus, 76, 0.22));
    if (phase === 'demo') {
        const inst = rhythmInstrumentOf(run);
        run.tl.targets.forEach(tg => {
            if (inst) {
                // ★ は みじかく。2分音符 いじょうは トレモロ（トレモロ する 楽器だけ）
                TamaSound.instrumentNote(inst, run.start + tg.t, tg.star ? 0.2 : (tg.end - tg.t) * 0.92,
                    { bus: run.bus, roll: !tg.star && tg.ticks >= RHYTHM_ROLL_TICKS });
            } else if (tg.star) TamaSound.drum(run.start + tg.t, run.bus);
            else TamaSound.tone(run.start + tg.t, (tg.end - tg.t) * 0.92, run.bus);
        });
    }
    if (phase === 'play') {
        problemState.problemStartedAt = Date.now();
        startTimer();
    }
    rhythm.raf = requestAnimationFrame(rhythmFrame);
}

// スタートからの びょう（聞こえている 音で）。judged は ちょうせいの ずれを ひいた もの
function rhythmNow(judged = false) {
    const run = rhythm.run;
    const offset = judged && !run.def.calibrate ? rhythmOffset() : 0;
    return TamaSound.heardTime() - run.start - offset;
}

// たての せん：拍ごとに 1つずつ すすむ（拍の あいだは とまっている）
//   はじめの カウントの あいだは 1拍めの ところで うすく まつ（wait）。おわったら けす（hide）
function rhythmPlaceHead(tick) {
    const run = rhythm.run;
    const head = document.querySelector('#rhythmLane .rh-playhead');
    if (!run || !head) return;
    const tl = run.tl;
    const wait = tick < tl.countTicks;
    const hide = tick >= tl.endTick;
    const beat = wait ? tl.countTicks : tl.countTicks + Math.floor((Math.min(tick, tl.endTick - 1) - tl.countTicks) / tl.meter.pulse) * tl.meter.pulse;
    const p = run.layout.pos(beat);
    const transform = `translate(${p.x} ${p.row * RHYTHM_ROW_H})`;
    if (head.getAttribute('transform') !== transform) head.setAttribute('transform', transform);
    head.classList.toggle('wait', wait);
    head.classList.toggle('hide', hide);
}

// カウントダウンの ○（がくふの 上。カウントの 拍の 数だけ。しょうせつの 頭は 大きめ）
//   カウントの あいだ、左から じゅんに 光っていき（光った ○は 光った まま）、さいごの ○の つぎが 曲の 入り
function rhythmMakeCountDots(tl) {
    const box = document.getElementById('rhythmCountDots');
    const pulses = tl.meter.bar / tl.meter.pulse;
    box.innerHTML = Array.from({ length: tl.countBars }, () => '<span class="rh-cd-bar">'
        + Array.from({ length: pulses }, (_, p) => `<span class="rh-cd${p === 0 ? ' head' : ''}"></span>`).join('')
        + '</span>').join('');
}

// いくつめの ○まで 光らせるか（n こ。0 で ぜんぶ けす）
function rhythmLightCountDots(n) {
    document.querySelectorAll('#rhythmCountDots .rh-cd').forEach((dot, i) => {
        const on = i < n;
        if (dot.classList.contains('on') !== on) dot.classList.toggle('on', on);
    });
}

// はじめの カウント：たいこに 大きく 数、がくふの 上の ○を 左から じゅんに 光らせる（曲に 入ったら けす）
function rhythmShowCount(tick) {
    const tl = rhythm.run.tl;
    const counting = tick >= 0 && tick < tl.countTicks;
    const count = Math.floor((tick % tl.meter.bar) / tl.meter.pulse);
    rhythmPadLabel(counting ? count + 1 : null);
    rhythmLightCountDots(counting ? Math.floor(tick / tl.meter.pulse) + 1 : 0);
}

// たいこの 文字：はじめの カウントの あいだは 1・2・3・4（大きく）。ほかは おす（★の レベルは ★）
function rhythmPadLabel(count = null) {
    const run = rhythm.run;
    const pad = document.getElementById('rhythmPad');
    const text = count !== null ? String(count) : run && run.def.beat ? '★' : 'おす';
    const span = pad.querySelector('span');
    if (span.textContent !== text) span.textContent = text;
    pad.classList.toggle('counting', count !== null);
}

// がくふの 高さに 合わせて、下の ことば・ボタンの 場所を きめる（--rh-stage-h）
function rhythmMeasureStage() {
    const stage = document.querySelector('#rhythmScreen .rhythm-stage');
    if (!stage || !stage.offsetHeight) return;
    document.documentElement.style.setProperty('--rh-stage-h', `${stage.offsetHeight}px`); // けっかの 画面も がくふの 下に（css）
}

function rhythmFrame() {
    const run = rhythm.run;
    if (!run || (run.phase !== 'demo' && run.phase !== 'play')) return;
    const tl = run.tl;
    const now = rhythmNow();
    const tick = tl.tickAt(now);
    rhythmPlaceHead(tick);
    rhythmShowCount(tick);

    if (run.phase === 'play') rhythmCheck(rhythmNow(true));

    if (now > tl.endT + 0.4) {
        if (run.phase === 'demo') {
            if (run.bus) run.bus.disconnect();
            rhythmShowReady();
        } else {
            rhythmFinish();
        }
        return;
    }
    rhythm.raf = requestAnimationFrame(rhythmFrame);
}


// ---------- おす・はなす ----------

function rhythmBindInput() {
    if (rhythm.inputBound) return;
    rhythm.inputBound = true;
    // がくふの 高さが かわったら（画面の はば）、下の ことば・ボタンも うごかす
    if (window.ResizeObserver) new ResizeObserver(rhythmMeasureStage).observe(document.querySelector('#rhythmScreen .rhythm-stage'));
    const onScreen = () => document.getElementById('rhythmScreen').style.display === 'block';
    // 画面の どこを おしても いい（ドロップの上でも）。ボタン・モーダルは のぞく
    document.addEventListener('pointerdown', event => {
        if (!onScreen()) return;
        if (event.target.closest('button, #completionModal, #mistakeModal, #dataModal, input, label, #rhythmMake')) return;
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        rhythmInputDown({ pointerId: event.pointerId }, event.timeStamp);
    }, true);
    const up = event => {
        if (rhythm.press && rhythm.press.pointerId === event.pointerId) rhythmInputUp(event.timeStamp);
    };
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', up, true);
    document.addEventListener('keydown', event => {
        if (!onScreen()) return;
        if (event.repeat || !(event.code === 'Space' || event.code === 'Enter' || /^Key[A-Z]$/.test(event.code))) return;
        if (event.code === 'Space') event.preventDefault();
        rhythmInputDown({ code: event.code }, event.timeStamp);
    });
    document.addEventListener('keyup', event => {
        if (rhythm.press && rhythm.press.code === event.code) rhythmInputUp(event.timeStamp);
    });
}

function rhythmInputDown(press, eventTimeStamp) {
    if (rhythm.press) rhythmInputUp(eventTimeStamp); // 2本めの ゆび：まえの ほうは はなした ことに
    rhythm.press = press;
    rhythmPress(TamaSound.heardTime(eventTimeStamp));
}

function rhythmInputUp(eventTimeStamp) {
    rhythm.press = null;
    rhythmRelease(TamaSound.heardTime(eventTimeStamp));
}

function rhythmStopTone() {
    if (rhythm.tone) rhythm.tone.release();
    rhythm.tone = null;
}

// おした（heard は 音の時計の 時刻）
function rhythmPress(heard) {
    const run = rhythm.run;
    if (!run || run.phase === 'done') return;
    rhythmStopTone();
    const inst = rhythmInstrumentOf(run);
    if (inst) rhythm.tone = TamaSound.instrumentStart(inst, { roll: rhythmRollAt(run, heard) });
    else if (run.def.beat) TamaSound.drum();
    else rhythm.tone = TamaSound.toneStart();
    const pad = document.getElementById('rhythmPad');
    pad.classList.remove('hit');
    void pad.offsetWidth;
    pad.classList.add('hit', 'down');
    run.pressing = true;
    if (run.phase !== 'play') return;

    const def = run.def;
    const calibrate = !!def.calibrate;
    const t = heard - run.start - (calibrate ? 0 : rhythmOffset());
    const window = calibrate ? 0.35 : def.good;
    // おした かず（カウントの ところは かぞえない。1つめの 音符を はやめに おした ぶんは かぞえる）
    if (!calibrate && t >= run.tl.timeOf(run.tl.countTicks) - def.good) run.counts.presses++;
    let best = null;
    run.tl.targets.forEach(tg => {
        if (tg.result) return;
        const diff = t - tg.t;
        if (Math.abs(diff) <= window && (!best || Math.abs(diff) < Math.abs(best.diff))) best = { tg, diff };
    });

    if (best) {
        const { tg, diff } = best;
        if (calibrate) {
            run.taps.push(diff);
            tg.result = 'perfect';
        } else {
            tg.result = Math.abs(diff) <= def.perfect ? 'perfect' : 'good';
        }
        rhythmMarkNote(tg);
        run.held = tg.star ? null : tg;
        rhythmFlash(calibrate ? 'tap' : tg.result);
        return;
    }
    run.held = null;
    // 休符の ところで あたらしく おした → ミス（1つの 休符で 1かい だけ かぞえる）
    //   つぎの 音符の すこし まえ（いいね の はんい）なら、それは はやめに おした 音符（上で きまる）
    const rest = run.tl.rests.find(r => t >= r.t - 0.02 && t < r.end);
    if (rest && !calibrate) {
        rhythmFlash('miss');
        document.querySelectorAll(`#rhythmLane .rh-restmark[data-r="${run.tl.rests.indexOf(rest)}"]`).forEach(el => el.classList.add('miss'));
        if (!rest.missed) rhythmAddMistake(rest.bar, '休符で おした');
        rest.missed = true;
    }
}

// はなした
function rhythmRelease(heard) {
    const run = rhythm.run;
    rhythmStopTone();
    document.getElementById('rhythmPad').classList.remove('down');
    if (run) run.pressing = false;
    if (!run || run.phase !== 'play') return;
    const tg = run.held;
    run.held = null;
    if (!tg || tg.len || !tg.checkLen) return;
    const t = heard - run.start - rhythmOffset();
    rhythmFillNote(tg, t);
    if (rhythmGauge(tg, (t - tg.t) / (tg.end - tg.t)) < RHYTHM_PASS - 1e-9) {
        tg.len = 'short';
        run.counts.short++;
        run.barFlags.add(tg.bar);
        rhythmMarkNote(tg, 'short');
        rhythmFlash('short');
    } else {
        tg.len = 'ok';
    }
}

// 毎フレーム：まにあわなかった 音符・休符まで おしつづけ・しょうせつの おわり
function rhythmCheck(now) {
    const run = rhythm.run;
    const def = run.def;
    const window = def.calibrate ? 0.35 : def.good;
    run.tl.targets.forEach(tg => {
        if (tg.result || now - tg.t <= window) return;
        tg.result = 'miss';
        rhythmMarkNote(tg);
        if (!def.calibrate) {
            rhythmFlash('miss');
            rhythmAddMistake(tg.bar, tg.star ? '★を おせなかった' : `${tg.syl.split('|')[0] || ''}を おせなかった`);
        }
    });

    // おしつづけている 音符：帯を うめる。休符に 入っても おしていたら「おしい！」
    const held = run.held;
    if (held && run.pressing) {
        rhythmFillNote(held, now);
        if (held.restAfter && !held.len) {
            const grace = Math.min(0.15, (held.restEnd - held.restT) * 0.4);
            if (now > held.restT + grace) {
                held.len = 'late';
                run.counts.late++;
                run.barFlags.add(held.bar);
                rhythmMarkNote(held, 'late');
                rhythmFlash('late');
                // 休符を 休めなかった：その 休符も オレンジに（休符で あたらしく おした ミスは 赤）
                const ri = run.tl.rests.findIndex(r => r.tick === held.restAfter.tick);
                if (ri >= 0) {
                    run.tl.rests[ri].invaded = true;
                    document.querySelectorAll(`#rhythmLane .rh-restmark[data-r="${ri}"]`).forEach(el => el.classList.add('late'));
                }
            }
        }
    }

    // しょうせつが おわったら：入りが ぜんぶ ぴったりなら 金の ドロップが とぶ
    const tickNow = run.tl.tickAt(now);
    run.bars.forEach((bar, b) => {
        if (run.barDone.has(b)) return;
        const targets = run.tl.targets.filter(tg => tg.bar === b);
        if (targets.some(tg => !tg.result)) return;
        if (tickNow < run.tl.countTicks + (b + 1) * run.tl.meter.bar + 2) return;
        if (run.held && run.held.bar === b && run.pressing && run.held.checkLen && !run.held.len) return; // まだ おしている
        run.barDone.add(b);
        const clean = targets.every(tg => tg.result !== 'miss') && !run.barFlags.has(b);
        const perfect = targets.every(tg => tg.result === 'perfect') && !run.barFlags.has(b);
        const label = def.beat ? '★'.repeat(targets.length) : bar.map(id => RHYTHM_CELLS[id].ev.map(e => e[2].replace(/\|/g, '')).join('')).join('・');
        History.recordProblem(currentMode.id, label, clean, 0);
        if (perfect && !def.calibrate) throwCoin(problemState.level, true, 50, 1);
    });
}

// ゲージを うめる（now は スタートからの びょう）
function rhythmFillNote(tg, now) {
    const run = rhythm.run;
    const g = rhythmGauge(tg, (now - tg.t) / (tg.end - tg.t));
    if (g >= 1 - 1e-9) tg.full = true;
    tg.gauge = Math.max(tg.gauge || 0, g); // せいかくさ（rhythmAccuracy）に つかう
    const fill = document.querySelector(`#rhythmLane .rh-fill[data-f="${run.tl.targets.indexOf(tg)}"]`);
    if (!fill) return; // ゲージを 見せない しょうせつ（RHYTHM_GAUGE_BARS）
    fill.setAttribute('width', Math.max(0, g * Number(fill.dataset.w)));
    fill.classList.toggle('pass', g >= RHYTHM_PASS - 1e-9);
    fill.classList.toggle('full', g >= 1 - 1e-9);
}

function rhythmAddMistake(bar, what) {
    const run = rhythm.run;
    run.barFlags.add(bar);
    problemState.mistakeCount++;
    problemState.levelMistakes++;
    problemState.mistakes.push({ bar: bar + 1, what });
}

function rhythmMarkNote(tg, cls = tg.result) {
    const index = rhythm.run.tl.targets.indexOf(tg);
    document.querySelectorAll(`#rhythmLane .rh-note[data-n="${index}"]`).forEach(el => el.classList.add(cls));
}

// はんていを 色で 見せる：たての せんが その 色に 光る。ぴったりは せんの 上に キラッと ★
//   kind：perfect・good・short・late・miss・tap（ちょうせい）
function rhythmFlash(kind) {
    const line = document.querySelector('#rhythmLane .rh-playhead');
    if (!line) return;
    line.dataset.kind = kind;
    line.classList.remove('flash');
    void line.getBoundingClientRect();
    line.classList.add('flash');
    if (kind !== 'perfect') return;
    const popup = document.getElementById('rhythmPopup');
    const box = line.getBoundingClientRect();
    const stage = popup.parentElement.getBoundingClientRect();
    popup.style.left = `${box.left + box.width / 2 - stage.left}px`;
    popup.style.top = `${box.top - stage.top - 6}px`;
    popup.textContent = '★';
    popup.className = 'rhythm-popup sparkle';
    void popup.offsetWidth;
    popup.classList.add('show');
}


// ---------- おわり ----------

// おわり：せいかくさ（rhythmAccuracy）と 入りの ずれで ドロップと つぎを きめる（Ver.6.3.104〜。6.3.105 で ドロップなしを きびしく）
//   入りの ずれ ＝ ぴったりで ない 入り（いいね・おせなかった）と 休符で おした ところの 数（rhythmZure）
//   ドロップ なし（せいかくさも 50% まで）：音符より おおく おした・すくなく おした（rhythmPressMismatch。休符で おした ぶんも 入る）、
//     入りの ずれが 4こ いじょう
//   gold   入りの ずれ 0・せいかくさ 90% いじょう → 金。つぎの もんだい
//   normal 入りの ずれ 0・せいかくさ 80% いじょう → そのレベルの 色。つぎの もんだい
//   gray   入りの ずれ 1こ まで・せいかくさ 70% いじょう → はいいろ（べた塗り）。おなじ もんだいを もういちど
//   none   それ いがい（70% みまんは かならず なし）→ ドロップ なし。おなじ もんだいを もういちど
//   はやさの スタンプは gold・normal の とき
const RHYTHM_GRADES = [
    { outcome: 'gold', maxZure: 0, minAccuracy: 90 },
    { outcome: 'normal', maxZure: 0, minAccuracy: 80 },
    { outcome: 'gray', maxZure: 1, minAccuracy: 70 },
];
const RHYTHM_FAIL_ZURE = 4;  // 入りの ずれが この 数 いじょうで ドロップ なし
const RHYTHM_FAIL_CAP = 50;  // ドロップ なしの とき（おしすぎ・おしたりない・ずれ 4こ いじょう）の せいかくさの 上かぎり
const RHYTHM_GRAY = '/img/Nmaru.png';

// おした 数と 音符の 数が ちがう：'many'（おおく おした）・'few'（すくなく おした）・null
function rhythmPressMismatch(run) {
    const presses = run.counts.presses;
    const notes = run.tl.targets.length;
    return presses > notes ? 'many' : presses < notes ? 'few' : null;
}

// 入りの ずれ：ぴったりで ない 入り（いいね・おせなかった）と 休符で おした ところの 数
function rhythmZure(run) {
    return run.tl.targets.filter(tg => tg.result !== 'perfect').length
        + run.tl.rests.filter(r => r.missed).length;
}

// ドロップ なしに なる（せいかくさも 50% まで）
function rhythmFailed(run) {
    return !!rhythmPressMismatch(run) || rhythmZure(run) >= RHYTHM_FAIL_ZURE;
}

function rhythmGradeOf(zure, accuracy, failed = false) {
    if (failed) return 'none';
    const grade = RHYTHM_GRADES.find(g => zure <= g.maxZure && accuracy >= g.minAccuracy);
    return grade ? grade.outcome : 'none';
}

function rhythmOutcome(run) {
    return rhythmGradeOf(rhythmZure(run), rhythmAccuracy(run), rhythmFailed(run));
}

// せいかくさ（0〜100%）：がくふを どれだけ せいかくに えんそう できたか
//   音符 1こ ＝ 1てん
//     入り：ぴったり 1・いいね 0.5・ミス 0
//     長さを 見る 音符（8ぶ いじょう）は 入り はんぶん ＋ 長さ はんぶん
//       長さは、音符の 長さの はんぶん（ゲージ 75%）まで おせば まんてん。それより みじかいと きびしく へる
//       （はんぶんまでの どこまで おしたか を 2じょう：3わりで 0.36、2わりで 0.16）
//   休符は てんに しない。休符で おした・休めなかった（まえの 音を のばしすぎた）ら 1こに つき わる 数が 1 ふえる
//   音符より おおく おした ぶんも、1かいに つき わる 数が 1 ふえる
//   ぜんぶ ぴったり・長さ OK・休符も 休めた ときだけ 100%
//   おしすぎ・おしたりない・入りの ずれ 4こ いじょう は 50% まで（rhythmFailed）
const RHYTHM_ENTRY_SCORE = { perfect: 1, good: 0.5, miss: 0 };
const RHYTHM_LEN_SHARE = 0.5;

function rhythmLengthScore(tg) {
    const reach = Math.min(1, (tg.gauge || 0) / RHYTHM_PASS); // 1 ＝ 長さの はんぶん まで おした
    return reach * reach;
}

function rhythmAccuracy(run) {
    const tl = run.tl;
    let score = 0;
    let total = 0;
    tl.targets.forEach(tg => {
        const entry = RHYTHM_ENTRY_SCORE[tg.result] || 0;
        const len = entry > 0 ? rhythmLengthScore(tg) : 0;
        score += tg.checkLen ? entry * (1 - RHYTHM_LEN_SHARE) + len * RHYTHM_LEN_SHARE : entry;
        total += 1;
    });
    total += tl.rests.filter(r => r.missed || r.invaded).length;
    total += Math.max(0, run.counts.presses - tl.targets.length);
    const pct = !total || score >= total - 1e-9 ? 100 : Math.min(99, Math.floor((score / total) * 100 + 1e-9));
    return rhythmFailed(run) ? Math.min(RHYTHM_FAIL_CAP, pct) : pct;
}

function rhythmFinish() {
    const run = rhythm.run;
    run.phase = 'done';
    if (run.bus) run.bus.disconnect();
    rhythmStopTone();
    rhythmPadLabel();
    rhythmLightCountDots(0);
    rhythmPlaceHead(run.tl.endTick);
    const level = problemState.level;
    stopTimer();
    const targets = run.tl.targets;
    const misses = problemState.levelMistakes;
    const { late } = run.counts;
    let drop = null;
    let outcome = 'gold';

    if (run.def.calibrate) {
        // ちょうせい：おした ずれの まんなか（中央値）を おぼえる
        if (run.taps.length < 5) {
            if (run.bus) run.bus.disconnect();
            targets.forEach(tg => { tg.result = null; });
            document.querySelectorAll('#rhythmLane .rh-note').forEach(n => n.classList.remove('perfect', 'good', 'miss'));
            rhythmShowReady('ピッ に 合わせて、5かい いじょう おしてね。もういちど！');
            return;
        }
        const sorted = [...run.taps].sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)];
        const offset = Math.max(-0.3, Math.min(0.3, median));
        TamaStore.writeJSON(RHYTHM_OFFSET_KEY, Math.round(offset * 1000) / 1000);
        const ms = Math.round(offset * 1000);
        document.getElementById('modalTitle').textContent = 'ちょうせい できたよ！';
        document.getElementById('clearTime').textContent = `ずれ ${ms >= 0 ? '+' : ''}${ms}ミリびょう（${Math.abs(ms) < 30 ? 'ぴったり' : ms > 0 ? 'すこし おそめ' : 'すこし はやめ'}）`;
        document.getElementById('bestTime').textContent = 'この ずれの ぶんを なおして はんていするよ';
        rhythm.next = null;
        drop = createRewardCoin(level, false); // ちょうせいは いつも そのレベルの色
    } else {
        run.accuracy = rhythmAccuracy(run);
        outcome = rhythmOutcome(run);
        run.outcome = outcome;
        const same = outcome === 'gray' || outcome === 'none';
        // おなじ もんだいを もういちど（はやさも おなじ）。つぎの もんだいは あたらしく つくる
        rhythm.next = same ? { level, bars: run.bars, backingBars: run.backingBars, bpm: run.bpm, flood: run.flood } : null;
        if (run.def.make && !same) { rhythm.made = null; rhythm.maker = null; } // つくる：つぎは あたらしい カードで
        document.getElementById('modalTitle').textContent = same ? 'もういちど ちょうせん！' : currentMode.texts.clearTitle(level);
        // けっかの 画面は せいかくさ（%）を 大きく。こまかい かずは のせない（見ない ので）
        document.getElementById('clearTime').innerHTML = `<span class="rhythm-accuracy-label">せいかくさ</span> <span class="rhythm-accuracy">${run.accuracy}<small>%</small></span>`;
        // ひとこと：つぎに なにを すれば いいか（いちばん 大きい りゆう を 1つ）
        const zure = rhythmZure(run);
        const mismatch = rhythmPressMismatch(run);
        const restPressed = run.tl.rests.some(r => r.missed);
        const why = mismatch === 'many' && restPressed ? `休符で おした ところが あったよ（音符 ${targets.length}こ・おした ${run.counts.presses}かい）`
            : mismatch === 'many' ? `音符より おおく おしたよ（音符 ${targets.length}こ・おした ${run.counts.presses}かい）`
            : mismatch === 'few' ? `音符より すくなく おしたよ（音符 ${targets.length}こ・おした ${run.counts.presses}かい）`
            : zure >= RHYTHM_FAIL_ZURE ? `ずれた 入りが おおかったよ（${zure}こ）`
            : late > 0 ? '休符まで のばした ところが あったよ（オレンジの 休符）'
            : zure > 0 ? 'ぴったりで ない 入りが あったよ'
            : run.counts.short > 0 ? '音を もっと のばしてみよう'
            : 'もうすこし ていねいに';
        const notes = {
            gold: 'すごい！ 金の ドロップ',
            normal: `あと すこし！ 90% で 金の ドロップ。${why}`,
            gray: `${why}。おなじ もんだいを もういちど`,
            none: `${why}。おなじ もんだいを もういちど`,
        };
        const stamp = same ? '' : rhythmGiveStamp(level, run.bpm);
        document.getElementById('bestTime').textContent = stamp ? `${stamp}　${notes[outcome]}` : notes[outcome];
        if (outcome !== 'none') {
            drop = createRewardCoin(level, outcome === 'gold', outcome === 'gold', outcome === 'gray' ? RHYTHM_GRAY : null);
        }
    }
    const weakResult = document.getElementById('weakClearResult');
    if (weakResult) weakResult.style.display = 'none';
    // 「もういちど」の ボタン：おなじ もんだい か つぎの もんだい か（rhythmStopLevel で もとに もどす）
    const retry = document.querySelector('#completionModal button[onclick="retryLevel()"]');
    if (retry) retry.textContent = rhythm.next ? 'もういちど おなじ もんだい' : (rhythm.run && rhythm.run.def.make) ? 'あたらしく つくる' : 'つぎの もんだい';
    document.getElementById('completionModal').style.display = 'flex';
    problemState.mistakeCount = misses;
    History.addEntry({
        mode: currentMode.id, level, ms: endTime - startTime, total: targets.length,
        miss: misses, cleared: !!drop, drop, paused: false, weakChallenge: false,
    });
}

// クリアした はやさに スタンプ。あたらしく ひらいた ことを ことばで かえす（なければ ''）
function rhythmGiveStamp(level, bpm) {
    const def = MODES.rhythm.levels[level - 1];
    if (!def.tempos) return '';
    const got = rhythmStamps(level);
    if (got.includes(bpm)) return '';
    rhythmSetStamps(level, [...got, bpm]);
    const name = rhythmTempoName(def, bpm);
    if (rhythmStampsComplete(level) && def.stampUnlock) {
        delete rhythm.tempoChoice[level]; // そろったら おまかせ（ランダム）から
        return `${name} の スタンプ！ ${def.done || ''} つぎの レベルが ひらいたよ`;
    }
    if (bpm === def.tempos[0]) {
        const others = def.tempos.slice(1).map(b => rhythmTempoName(def, b)).join('・');
        return `${name} の スタンプ！ ${others} にも ちょうせん できるよ`;
    }
    return `${name} の スタンプ！`;
}

ENGINES.rhythm = {
    screenId: 'rhythmScreen',
    keypad: false,
    start: rhythmStartLevel,
    retry: rhythmRetryLevel,
    stop: rhythmStopLevel,
    onKey: () => {},
};

document.getElementById('rhythmDemo').addEventListener('click', () => rhythmBegin('demo'));
document.querySelectorAll('#rhythmSylToggle [data-syl]').forEach(button => button.addEventListener('click', () => {
    TamaStore.writeJSON(RHYTHM_SYL_KEY, button.dataset.syl);
    rhythmApplySyllables();
    button.blur(); // スペースキーで また きりかわらないように（スペースは「おす」）
}));
document.getElementById('rhythmStart').addEventListener('click', () => rhythmBegin('play'));
document.getElementById('rhythmRemake').addEventListener('click', () => {
    // つくりなおす（ならべた カードは のこって いる）
    const level = problemState.level;
    rhythm.made = null;
    rhythm.next = null;
    rhythmStopLevel();
    rhythmShowMaker(level);
});
document.getElementById('rhythmMakeAuto').addEventListener('click', () => rhythmMakeAuto());
document.getElementById('rhythmMakeClear').addEventListener('click', () => { if (rhythm.maker) { rhythm.maker.placed = []; rhythmRenderMaker(); } });
document.getElementById('rhythmMakeDone').addEventListener('click', () => rhythmMakeDone());
document.getElementById('rhythmMake').addEventListener('pointerdown', rhythmMakePointerDown);
