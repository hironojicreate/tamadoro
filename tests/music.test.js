// おんがくのへや・けんばんレッスン（js/music.js・js/sound.js・js/keyboard.js・js/engines/keys.js）
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:8765/';
let failures = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };

async function openPage(browser, path, storage = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route(/gstatic|googleapis|googletagmanager|jsdelivr/, r => r.abort());
  await page.addInitScript(s => { if (!sessionStorage.seeded) { for (const k in s) localStorage.setItem(k, s[k]); sessionStorage.seeded = 1; } }, storage);
  await page.goto(BASE + path);
  await page.waitForTimeout(500);
  return { page, errors: () => errors.filter(e => !/gstatic|googleapis|googletagmanager|jsdelivr|ERR_FAILED/.test(e)) };
}
// おんぷよみの データの 版（js/modes/notes.js の dataVersion）。ないと、入れておいた ドロップが はじめに 消える
const MUSIC_ON = { 'tamadoro.music.enabled': 'true', 'tamadoro.notes.dataVersion': '5' };
const command = (page, c) => page.evaluate(c => { const t = document.getElementById('commandInput'); t.value = c; t.dispatchEvent(new Event('input')); }, c);
const pressKey = (page, midi) => page.click(`#keysKeyboard .tk-key[data-midi="${midi}"]`);
const expected = page => page.evaluate(() => keysLesson.run && keysLesson.run.problem ? keysLesson.run.problem.notes[keysLesson.run.pos] : null);
const drops = (page, level) => page.evaluate(l => JSON.parse(localStorage.getItem(`keys_coins_${l}`) || '[]'), level);
const unlockAll = { ...MUSIC_ON };
for (let l = 1; l <= 8; l++) unlockAll[`keys_coins_${l}`] = JSON.stringify(Array(5).fill({ image: '/img/Lmaru.png' }));

// いまの問題を ぜんぶ正解する（つぎの問題が出るまで まつ）
async function answerAll(page) {
  for (let guard = 0; guard < 600; guard++) {
    const done = await page.evaluate(() => !keysLesson.run || keysLesson.run.finished);
    if (done) return;
    // つぎの 音と「うけつけ中か」は いっしょに よむ（べつべつに よむと、問題の きりかわりの あいだに ずれて
    // 「おわった 問題の つぎの 音（ない音）」を おしてしまう ことが あった）
    const { midi, accepting } = await page.evaluate(() => {
      const run = keysLesson.run;
      const m = run && run.problem ? run.problem.notes[run.pos] : undefined;
      return { midi: m === undefined ? null : m, accepting: !!(run && run.accepting) };
    });
    if (midi === null || !accepting) { await page.waitForTimeout(150); continue; }
    await pressKey(page, midi);
    await page.waitForTimeout(40);
  }
}

(async () => {
  const browser = await chromium.launch();

  // 1. ふだんは かくれている（/music on のときだけ）
  {
    const { page, errors } = await openPage(browser, 'index.html#/');
    ok(!(await page.isVisible('#homeMusic')), 'さいしょは「おんがくのへや」のボタンが かくれている');
    await page.evaluate(() => { location.hash = '#/music'; }); await page.waitForTimeout(300);
    ok(await page.isVisible('#homeScreen') && !(await page.isVisible('#musicScreen')), 'OFF のときは #/music を開いても さいしょの画面');
    await page.evaluate(() => { location.hash = '#/keys'; }); await page.waitForTimeout(300);
    ok(await page.isVisible('#homeScreen') && !(await page.isVisible('#openingScreen')), 'OFF のときは #/keys を開いても さいしょの画面');

    // 設定（歯車）の入力欄は、さいしょの画面にも出る
    await page.click('#openDataModalHome'); await page.waitForTimeout(200);
    ok(await page.isVisible('#commandInput'), 'さいしょの画面の設定に 入力欄がある');
    ok(!(await page.$eval('#commandInput', e => e.placeholder)).includes('music'), '入力欄に /music のことは書いていない（ためしているあいだは ないしょ）');
    await command(page, '/rescue'); await page.waitForTimeout(200);
    ok(!(await page.isVisible('#rescueModal')), 'さいしょの画面では /rescue は なにもしない（エラーにならない）');
    await command(page, '/music on'); await page.waitForTimeout(300);
    ok(await page.isVisible('#homeMusic'), '/music on で「おんがくのへや」のボタンが出る');
    ok(!(await page.isVisible('#dataModal')), '/music on のあと、設定はとじる');
    await page.evaluate(() => { location.hash = '#/'; }); await page.waitForTimeout(200);
    await page.reload(); await page.waitForTimeout(500);
    ok(await page.isVisible('#homeMusic'), '読みこみなおしても 出たまま');
    await page.click('#homeMusic'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => location.hash) === '#/music' && await page.isVisible('#musicScreen'), 'ボタンで おんがくのへやへ');
    ok(await page.evaluate(() => document.title) === 'タマの おんがくのへや', 'へやの タイトル');
    ok((await page.$$('#musicScreen .music-lesson.coming')).length === 0
      && (await page.$$eval('#musicScreen .music-lesson', l => l.filter(b => b.offsetParent !== null).map(b => b.id).join())) === 'musicKeys,musicBlack,musicPiano,musicNotes,musicNotesBass,musicRhythm',
      'レッスンは 6こ（おんぷよみ ヘおん を ふくむ。ヘおんよみ（トロンボーン・ユーフォ／チューバ）は かくしている。じゅんびちゅう なし）');

    // おと あり／なし
    ok((await page.textContent('#musicSound')).includes('あり'), 'さいしょは おと あり');
    await page.click('#musicSound'); await page.waitForTimeout(100);
    ok((await page.textContent('#musicSound')).includes('なし') && await page.evaluate(() => TamaSound.muted), '「おと」を押すと おと なし');
    await page.click('#musicSound'); await page.waitForTimeout(100);
    ok(await page.evaluate(() => !TamaSound.muted), 'もういちど押すと おと あり');

    // けんばん → レベル選択 →「もどる」で へやへ
    await page.click('#musicKeys'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => location.hash) === '#/keys' && await page.isVisible('#openingScreen'), 'けんばんの レベル選択');
    ok(await page.isVisible('#openingScreen .title-keys') && !(await page.isVisible('#openingScreen .title-add')), 'タイトルは「タマのけんばんドロップス」');
    ok(!(await page.isVisible('#goToRecords')) && !(await page.isVisible('#toggleWeakMode')), 'けんばんでは「きろく」「にがてちょうせん」は まだ出さない');
    ok((await page.$$('.select-level-buttons button')).length === 9, 'レベルは9こ（おとあそび〜オニ）');
    ok(await page.isVisible('#level1') && !(await page.isVisible('#level2')), 'さいしょは おとあそび だけ');
    await page.click('#goToIndex'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => location.hash) === '#/music', 'けんばんの「もどる」は おんがくのへやへ');
    await page.click('#musicBack'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => location.hash) === '#/' && await page.isVisible('#homeScreen'), 'へやの「もどる」で さいしょの画面へ');

    // /music off
    await page.click('#openDataModalHome'); await page.waitForTimeout(200);
    await command(page, '/music off'); await page.waitForTimeout(300);
    ok(!(await page.isVisible('#homeMusic')), '/music off で かくれる');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 1b. ひみつの しかけ：さいしょの画面で Shift ＋「ひきざん」5かい（タブレットは「たしざん」を おさえて「ひきざん」5かい）で 出る・かくれる
  {
    const { page, errors } = await openPage(browser, 'index.html#/');
    const state = () => page.evaluate(() => ({ on: TamaMusic.enabled(), hash: location.hash, shown: getComputedStyle(document.getElementById('homeMusic')).display !== 'none' }));
    for (let i = 0; i < 4; i++) { await page.click('#homeSub', { modifiers: ['Shift'] }); await page.waitForTimeout(60); }
    const four = await state();
    await page.click('#homeSub', { modifiers: ['Shift'] }); await page.waitForTimeout(150);
    const five = await state();
    ok(!four.on && four.hash === '#/' && five.on && five.shown && five.hash === '#/' && (await page.textContent('#notification')).includes('ON'),
      `Shift ＋ ひきざん 5かいで おんがくのへやが 出る（4かいでは まだ。画面は うつらない）${JSON.stringify([four, five])}`);
    for (let i = 0; i < 5; i++) { await page.click('#homeSub', { modifiers: ['Shift'] }); await page.waitForTimeout(60); }
    const off = await state();
    ok(!off.on && !off.shown && off.hash === '#/', 'もう いちど 5かいで かくれる');
    // タブレット：たしざんを おさえた まま、べつの 指で ひきざんを 5かい（はなしても たしざんに うつらない）
    await page.evaluate(() => {
      const fire = (el, type, id) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch', pointerId: id, isPrimary: id === 1 }));
      const add = document.getElementById('homeAdd'), sub = document.getElementById('homeSub');
      fire(add, 'pointerdown', 1);
      for (let i = 0; i < 5; i++) { fire(sub, 'pointerdown', 2 + i); fire(sub, 'pointerup', 2 + i); sub.click(); }
      fire(add, 'pointerup', 1);
      add.click();
    });
    await page.waitForTimeout(150);
    const tablet = await state();
    ok(tablet.on && tablet.shown && tablet.hash === '#/', `タブレット：たしざんを おさえて ひきざん 5かいで 出る ${JSON.stringify(tablet)}`);
    // ゆっくり おした ときは かぞえない
    await page.evaluate(() => { TamaMusicSecret.GAP = 100; });
    for (let i = 0; i < 5; i++) { await page.click('#homeSub', { modifiers: ['Shift'] }); await page.waitForTimeout(250); }
    ok((await state()).on, 'あいだが あいた ときは かぞえない');
    await page.evaluate(() => { TamaMusicSecret.GAP = 3000; });
    // ふつうの クリックは いつもどおり
    await page.waitForTimeout(900);
    await page.click('#homeSub'); await page.waitForTimeout(300);
    ok((await state()).hash === '#/sub', 'ふつうの クリックは ひきざんへ');
    await page.evaluate(() => TamaMusic.setEnabled(false));
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 2. おとあそび：10かい鳴らすと クリア（ドロップは そのレベルの色。金ではない）
  {
    const { page, errors } = await openPage(browser, 'index.html#/keys', MUSIC_ON);
    await page.click('#level1'); await page.waitForTimeout(300);
    ok(await page.isVisible('#keysScreen') && !(await page.isVisible('#keypadScreen')), 'けんばんの画面（テンキーは出ない）');
    ok((await page.$$('#keysKeyboard .tk-key')).length > 20, 'けんばんが出る');
    const firstWhite = await page.$eval('#keysKeyboard .tk-white-key', e => Number(e.dataset.midi));
    ok(firstWhite !== 60 && firstWhite % 12 !== 0, `左はしは ドではない（${firstWhite}）`);
    await pressKey(page, 61); await page.waitForTimeout(100);
    ok((await page.textContent('#keysKeyboard .tk-balloon')) === 'ド♯／レ♭', '黒いけんばんは 2つの名前の ふきだし');
    for (const m of [60, 62, 64, 65, 67, 69, 71, 72, 74]) { await pressKey(page, m); await page.waitForTimeout(30); }
    await page.waitForTimeout(1000);
    ok(await page.$eval('#completionModal', e => e.style.display) === 'flex', '10かいで クリア');
    const d = await drops(page, 1);
    ok(d.length === 1 && d[0].image === '/img/Lmaru.png', `おとあそびの ドロップ（${d[0] && d[0].image}）`);
    const log = await page.evaluate(() => JSON.parse(localStorage.getItem('tamadoro.log.v1')).filter(e => e.mode === 'keys'));
    ok(log.length === 1 && log[0].cleared && log[0].level === 1, 'きろくに のこる');
    await page.click('#completionModal >> text=もんだいをえらぶ'); await page.waitForTimeout(300);
    ok(await page.isVisible('#level2'), 'Lv1 ドレミ が ひらく（おとあそびは ドロップ1こで）');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 3. Lv1 ドレミ：ぜんぶ正解すると 金のドロップ。黒いけんばん・うすいけんばんの あつかい
  {
    const { page, errors } = await openPage(browser, 'index.html#/keys', unlockAll);
    await page.click('#level2'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => keysLesson.run.deck.length) === 12, 'Lv1 は 12もん');
    const keys = await page.evaluate(() => keysLesson.run.deck.map(p => p.key));
    ok(keys.every((k, i) => i === 0 || k !== keys[i - 1]), `同じ音が つづかない（${keys.join('')}）`);
    ok(await page.$$eval('#keysKeyboard .tk-label', l => l.map(e => e.textContent).join('')) === 'ドレミ', 'ガイドは ド・レ・ミ だけ');
    ok(await page.$eval('#keysKeyboard .tk-key[data-midi="57"]', e => e.classList.contains('tk-dim')), 'つかわない けんばんは うすい');
    // うすい けんばんは まちがいに ならない
    await pressKey(page, 57); await page.waitForTimeout(100);
    ok(await page.evaluate(() => problemState.mistakeCount) === 0, 'うすい けんばんを おしても まちがいに ならない');
    ok((await page.textContent('#keysKeyboard .tk-balloon')).includes('あかるい'), 'うすい けんばんでは「あかるい けんばんで さがしてね」');
    await answerAll(page);
    await page.waitForTimeout(400);
    ok(await page.$eval('#completionModal', e => e.style.display) === 'flex', 'Lv1 クリア');
    ok(await page.textContent('#modalTitle') === 'Lv1 ドレミ、クリア！', 'クリアのタイトル');
    ok(await page.$eval('#completionModal > div', e => e.getBoundingClientRect().bottom) < await page.$eval('#keysKeyboard', e => e.getBoundingClientRect().top) - 32 * 2,
      'クリアの カードは 上のほう（けんばんの上に つもった ドロップと かさならない）');
    const d = await drops(page, 2);
    ok(d[d.length - 1].image === '/img/Gmaru.png', 'ノーミスなら 金のドロップ');
    const stats = await page.evaluate(() => History.getStats('keys'));
    ok(stats['ド'] && stats['レ'] && stats['ミ'] && stats['ド'].n === 4, '1おんずつ きろく（ド 4かい）');
    // もういちど
    await page.click('#completionModal >> text=もういちどちょうせん'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => keysLesson.run.index) === 1 && await page.$eval('#completionModal', e => e.style.display) === 'none', 'もういちど で はじめから');
    // まちがい：5かいで ざんねん
    for (let i = 0; i < 5; i++) {
      const midi = await expected(page);
      const wrong = [60, 62, 64].find(m => m !== midi);
      await pressKey(page, wrong); await page.waitForTimeout(80);
    }
    await page.waitForTimeout(200);
    ok(await page.$eval('#mistakeModal', e => e.style.display) === 'flex', '5かい まちがえると ざんねん');
    const items = await page.$$eval('#mistakeList li', l => l.map(x => x.textContent));
    ok(items.length === 5 && /^「(ド|レ|ミ)」で (ド|レ|ミ) を おした 【せいかいは (ド|レ|ミ)】$/.test(items[0]), `まちがいの いちらん：${items[0]}`);
    // はじめにもどる で とまる
    await page.click('#mistakeModal >> text=もんだいをえらぶ'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => keysLesson.run === null) && await page.isVisible('#openingScreen'), 'レベル選択に もどると レッスンは とまる');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 4. まちがえた問題は さいごに もういちど
  {
    const { page, errors } = await openPage(browser, 'index.html#/keys', unlockAll);
    await page.click('#level2'); await page.waitForTimeout(300);
    const midi = await expected(page);
    await pressKey(page, [60, 62, 64].find(m => m !== midi)); await page.waitForTimeout(80);
    await answerAll(page);
    await page.waitForTimeout(300);
    const log = await page.evaluate(() => JSON.parse(localStorage.getItem('tamadoro.log.v1')).filter(e => e.mode === 'keys').pop());
    ok(log && log.cleared && log.miss === 1, 'まちがえても さいごまで できる（miss 1）');
    const d = await drops(page, 2);
    ok(d[d.length - 1].image !== '/img/Gmaru.png', 'まちがえたら 金ではない');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 5. Lv3 まほう：ド と ソ の 名前が きえる
  {
    const { page, errors } = await openPage(browser, 'index.html#/keys', unlockAll);
    await page.click('#level4'); await page.waitForTimeout(300);
    ok(await page.$$eval('#keysKeyboard .tk-label', l => l.length) === 5, 'はじめは ド〜ソ の名前がある');
    ok(await page.evaluate(() => keysLesson.run.accepting) === false, 'まほうの あいだは こたえない');
    await page.waitForTimeout(3000);
    const labels = await page.$$eval('#keysKeyboard .tk-label', l => l.map(e => e.textContent).join(''));
    ok(labels === 'レミファ', `ドと ソの名前が きえた（${labels}）`);
    ok((await page.textContent('#keysHint')).includes('ひだりどなりが ド'), 'ヒントが出る');
    ok(await page.evaluate(() => keysLesson.run.accepting) === true, 'まほうのあと はじまる');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 6. Lv7 メロディ：左から じゅんばんに。和音の じゅんばん C → F → G → C
  {
    const { page, errors } = await openPage(browser, 'index.html#/keys', unlockAll);
    await page.click('#level8'); await page.waitForTimeout(300);
    const chords = await page.evaluate(() => keysLesson.run.deck.map(p => p.chord));
    ok(chords.length === 8 && chords.every((c, i) => c === ['C', 'F', 'G', 'C'][i % 4] || (i % 4 === 2 && c === 'G7')), `和音の じゅんばん（${chords.join(' ')}）`);
    const ends = await page.evaluate(() => keysLesson.run.deck.filter((p, i) => i % 4 === 3).map(p => p.notes[p.notes.length - 1]));
    ok(ends.every(m => m === 60 || m === 72), 'C にもどる メロディは ドで おわる');
    ok((await page.$$('#keysCards .keys-card')).length >= 3, 'カードが 3〜4まい');
    ok(await page.$$eval('#keysKeyboard .tk-label', l => l.length) === 0, 'メロディは 名前なし');
    const first = await expected(page);
    await pressKey(page, first); await page.waitForTimeout(80);
    ok(await page.evaluate(() => keysLesson.run.pos) === 1 && await page.$eval('#keysCards .keys-card[data-i="0"]', e => e.classList.contains('done')), '1おんめ 正解で つぎのカードへ');
    await answerAll(page);
    await page.waitForTimeout(300);
    ok(await page.$eval('#completionModal', e => e.style.display) === 'flex', 'メロディ クリア');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 7. オニ：けんばんの場所が かわる・ぜんぶ まぜる
  {
    const { page, errors } = await openPage(browser, 'index.html#/keys', unlockAll);
    ok(await page.isVisible('#level9'), 'オニが ひらく（Lv7 のドロップ5こ）');
    await page.click('#level9'); await page.waitForTimeout(300);
    const deck = await page.evaluate(() => keysLesson.run.deck.map(p => p.notes.length));
    ok(deck.length === 16 && deck.filter(n => n === 1).length === 12, 'オニは 1おん12もん＋メロディ4もん');
    const starts = new Set();
    for (let i = 0; i < 6; i++) {
      starts.add(await page.$eval('#keysKeyboard .tk-white-key', e => Number(e.dataset.midi)));
      const s = await page.evaluate(() => keysLesson.run.problem.notes.length);
      for (let j = 0; j < s; j++) { await pressKey(page, await expected(page)); await page.waitForTimeout(40); }
      await page.waitForTimeout(1000);
    }
    ok([...starts].every(m => m % 12 !== 0), `左はしは いつも ドではない（${[...starts].join(',')}）`);
    ok(starts.size >= 2, 'けんばんの場所が かわる');
    const blacks = await page.$$eval('#keysKeyboard .tk-black-key', l => l.length);
    ok(blacks === 10, `オニの 黒いけんばんは いつも 10こ（${blacks}）`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 7b. 見せる けんばんの はしで、黒いけんばんの かたまり（3こ・2こ）が かけない（3この かたまりが 2こに見えない）
  {
    const { page, errors } = await openPage(browser, 'index.html#/', MUSIC_ON);
    const bad = await page.evaluate(() => {
      const complete = ([from, to]) => {
        for (let m = from + 1; m < to; m++) {
          if (!TamaNotes.isBlack(m)) continue;
          const pc = m % 12, base = m - pc;
          const group = pc <= 3 ? [base + 1, base + 3] : [base + 6, base + 8, base + 10];
          if (!group.every(g => g > from && g < to)) return false;
        }
        return true;
      };
      const views = [...MODES.keys.levels.filter(l => l.view).map(l => [l.label, l.view]), ...KEYS_ONI_VIEWS.map(v => ['オニ', v])];
      return views.filter(([, v]) => !complete(v) || v[0] % 12 === 0).map(([label, v]) => `${label}:${v}`);
    });
    ok(bad.length === 0, `どのレベルも かたまりが かけない・左はしが ドでない ${bad.join(' ')}`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 7c. ごほうびのドロップは けんばんの上に 左から ならび、2だんめは あいだに はまる。指で うごかせる
  {
    const { page, errors } = await openPage(browser, 'index.html#/keys', unlockAll);
    await page.click('#level2'); await page.waitForTimeout(300);
    for (let i = 0; i < 3; i++) {
      await pressKey(page, await expected(page));
      await page.waitForTimeout(1000);
    }
    const kbTop = await page.$eval('#keysKeyboard', e => e.getBoundingClientRect().top);
    const pile = await page.$$eval('.coin.keys-pile', l => l.map(c => ({ left: parseFloat(c.style.left), top: parseFloat(c.style.top) })));
    ok(pile.length === 3, `正解ごとに 1こ つもる（${pile.length}）`);
    ok(pile.every((c, i) => c.left === i * 32 && Math.abs(c.top - (kbTop - 32)) < 0.5), `けんばんの上に 左から ならぶ（32px）${JSON.stringify(pile)}`);
    const slots = await page.evaluate(() => [keysPileSlot(25, 1280, 500, 50), keysPileSlot(26, 1280, 500, 50), keysPileSlot(25 + 25, 1280, 500, 50)]);
    ok(slots[0].left === 25 && Math.abs(slots[0].top - (450 - 50 * Math.sqrt(3) / 2)) < 0.01 && slots[1].left === 75,
      `画面の はしまで ならんだら 2だんめは あいだに はまる ${JSON.stringify(slots)}`);
    ok(slots[2].left === 0 && slots[2].top < slots[0].top, '3だんめは また 左はしから');
    // 指（マウス）で うごかす
    await page.mouse.move(16, kbTop - 16); await page.mouse.down(); await page.mouse.move(300, 200, { steps: 5 }); await page.mouse.up();
    const moved = await page.$eval('.coin.keys-pile', c => ({ left: parseFloat(c.style.left), top: parseFloat(c.style.top) }));
    ok(Math.abs(moved.left - 284) < 3 && Math.abs(moved.top - 184) < 3, `つもった ドロップを うごかせる ${JSON.stringify(moved)}`);
    // けんばんは ふさがれない（つぎの問題も こたえられる）
    const before = await page.evaluate(() => keysLesson.run.index);
    await pressKey(page, await expected(page)); await page.waitForTimeout(1000);
    ok(await page.evaluate(() => keysLesson.run.index) === before + 1, 'ドロップが つもっても けんばんを おせる');
    // レベル選択へ もどると とびちる
    await page.click('#keysScreen .returnButton'); await page.waitForTimeout(2900);
    ok((await page.$$('.coin.keys-pile')).length === 0, 'もどると とびちって なくなる');

    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 7d. じゆうにひこう：画面の はしから はしまで。音名かくにん
  {
    const { page, errors } = await openPage(browser, 'index.html#/music', MUSIC_ON);
    await page.click('#musicPiano'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => location.hash) === '#/piano' && await page.isVisible('#pianoScreen'), 'おんがくのへやから じゆうにひこうへ');
    const kb = await page.$eval('#pianoKeyboard', e => { const r = e.getBoundingClientRect(); return { left: r.left, width: r.width }; });
    ok(kb.left === 0 && kb.width === 1280, `けんばんは 画面の 左はしから 右はしまで ${JSON.stringify(kb)}`);
    const whites = await page.$$eval('#pianoKeyboard .tk-white-key', l => l.map(e => Number(e.dataset.midi)));
    ok(whites.length === 23 && whites.includes(60), `パソコンの はばでは 白いけんばん 23こ（まんなかの ドを ふくむ）（${whites.length}）`);
    ok((await page.$$('#pianoKeyboard .tk-dim')).length === 0 && (await page.$$('#pianoKeyboard .tk-label')).length === 0, 'うすい けんばん・名前は なし');
    ok((await page.textContent('#pianoNames')) === '音名かくにん：OFF', 'さいしょは 音名かくにん OFF');
    await page.click('#pianoKeyboard .tk-key[data-midi="60"]'); await page.waitForTimeout(100);
    ok((await page.$$('#pianoKeyboard .tk-balloon')).length === 0 && await page.$eval('#pianoName', e => e.innerHTML === ''), 'OFF のときは 名前を出さない');
    await page.click('#pianoNames'); await page.waitForTimeout(100);
    ok((await page.textContent('#pianoNames')) === '音名かくにん：ON', '押すと ON');
    await page.click('#pianoKeyboard .tk-key[data-midi="64"]'); await page.waitForTimeout(100);
    ok((await page.textContent('#pianoKeyboard .tk-balloon')) === 'ミ' && await page.$eval('#pianoName svg', e => e.getAttribute('aria-label')) === 'ミ', 'ON のときは さわった音の名前（ミ）');
    await page.click('#pianoKeyboard .tk-key[data-midi="70"]'); await page.waitForTimeout(100);
    ok(await page.$eval('#pianoName svg', e => e.getAttribute('aria-label')) === 'ラ♯／シ♭', '黒いけんばんは 2つの名前');
    ok(await page.evaluate(() => (keysLesson.run === null) && !document.querySelector('.coin')), 'ドロップは もらえない');
    await page.reload(); await page.waitForTimeout(500);
    ok((await page.textContent('#pianoNames')) === '音名かくにん：ON', 'ON は おぼえている');
    // 画面の はばで けんばんの数が かわる
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300);
    const phone = await page.$$eval('#pianoKeyboard .tk-white-key', l => l.map(e => Number(e.dataset.midi)));
    ok(phone.length === 10 && phone.includes(60), `スマホの はばでは 10こ（${phone.length}）`);
    // けんばんの はばの スライダー
    ok(await page.isVisible('#pianoWidth') && Number(await page.$eval('#pianoWidth', e => e.value)) === 40, 'スライダーは いまの はば（スマホ 40px）');
    await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(300);
    await page.$eval('#pianoWidth', e => { e.value = 80; e.dispatchEvent(new Event('input')); }); await page.waitForTimeout(100);
    const wide = await page.$$eval('#pianoKeyboard .tk-white-key', l => l.map(e => e.getBoundingClientRect().width));
    ok(wide.length === 16 && Math.abs(wide[0] - 80) < 1, `はばを 80px に すると 白いけんばん 16こ（${wide.length}・${Math.round(wide[0])}px）`);
    await page.$eval('#pianoWidth', e => { e.value = 28; e.dispatchEvent(new Event('input')); }); await page.waitForTimeout(100);
    ok((await page.$$('#pianoKeyboard .tk-white-key')).length === 46, 'はばを 28px に すると 46こ');
    await page.reload(); await page.waitForTimeout(500);
    ok((await page.$$('#pianoKeyboard .tk-white-key')).length === 46 && Number(await page.$eval('#pianoWidth', e => e.value)) === 28, 'はばは おぼえている');
    await page.click('#pianoBack'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => location.hash) === '#/music', '「もどる」で おんがくのへやへ');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }
  // 7e. じゆうにひこう：おと（ピアノ ⇄ ニャー。js/sing.js）
  {
    const { page, errors } = await openPage(browser, 'index.html#/piano', MUSIC_ON);
    ok((await page.textContent('#pianoSound')) === 'おと：ピアノ', 'さいしょは ピアノ');
    const spy = () => page.evaluate(() => {
      window.heard = [];
      const voice = TamaSing.voice.bind(TamaSing);
      const note = TamaSound.note.bind(TamaSound);
      TamaSing.voice = (midi, o) => { window.heard.push(`${o && o.kind}${midi}`); return voice(midi, o); };
      TamaSound.note = (midi, o) => { window.heard.push(`piano${midi}`); return note(midi, o); };
    });
    const press = async midis => { for (const midi of midis) { await page.click(`#pianoKeyboard .tk-key[data-midi="${midi}"]`); await page.waitForTimeout(40); } };
    await spy();
    await press([60, 61]);
    ok(JSON.stringify(await page.evaluate(() => window.heard)) === '["piano60","piano61"]', 'ピアノの ときは ピアノの音だけ');
    await page.click('#pianoSound'); await page.waitForTimeout(100);
    ok((await page.textContent('#pianoSound')) === 'おと：ニャー' && await page.$eval('#pianoSound', e => e.classList.contains('cat')), '押すと ニャー');
    await page.evaluate(() => { window.heard = []; });
    await press([60, 61, 62]);
    ok(JSON.stringify(await page.evaluate(() => window.heard)) === '["cat60","cat61","cat62"]', 'ニャーの ときは ネコの声だけ（黒いけんばんでも なく）');
    // 音名かくにん：ニャーの ときは 名前も ぜんぶ「ニャー」、ピアノの ときは ほんとうの 音名
    const shownName = async midi => {
      await page.click(`#pianoKeyboard .tk-key[data-midi="${midi}"]`); await page.waitForTimeout(80);
      return [await page.textContent(`#pianoKeyboard .tk-balloon[data-midi="${midi}"]`), await page.$eval('#pianoName svg', e => e.getAttribute('aria-label'))].join('|');
    };
    await page.click('#pianoNames'); await page.waitForTimeout(100);
    ok((await shownName(64)) === 'ニャー|ニャー' && (await shownName(70)) === 'ニャー|ニャー', 'ニャーの ときは 音名も「ニャー」（黒いけんばんも）');
    await page.click('#pianoSound'); await page.waitForTimeout(100);
    ok((await shownName(64)) === 'ミ|ミ' && (await shownName(70)) === 'ラ♯／シ♭|ラ♯／シ♭', 'ピアノに もどすと ほんとうの 音名');
    await page.click('#pianoSound'); await page.click('#pianoNames'); await page.waitForTimeout(100);
    // 声の高さは けんばんと 同じ（のばしている ところの 周期を はかる）
    const pitchCents = kind => page.evaluate(kind => [48, 60, 67, 72, 84].map(midi => {
      const rate = TamaSing.RATE;
      const b = TamaSing.render(midi, rate, kind);
      const from = Math.round(rate * 0.3), len = 2048;
      const r = []; let e0 = 0; for (let i = from; i < from + len; i++) e0 += b[i] * b[i];
      for (let lag = 0; lag < 1200; lag++) { let s = 0; for (let i = from; i < from + len; i++) s += b[i] * b[i + lag]; r[lag] = s / e0; }
      let lag = 5; while (r[lag] > 0.3) lag++;
      for (; lag < 1199; lag++) if (r[lag] > 0.8 && r[lag] >= r[lag - 1] && r[lag] >= r[lag + 1]) break;
      const exact = lag + (r[lag - 1] - r[lag + 1]) / (2 * (r[lag - 1] - 2 * r[lag] + r[lag + 1]));
      const want = 440 * Math.pow(2, (midi - 69) / 12);
      return Math.round(1200 * Math.log2(rate / exact / want));
    }), kind);
    const catCents = await pitchCents('cat');
    ok(catCents.every(c => Math.abs(c) <= 5), `ニャーの 高さは けんばんと 同じ（ずれ ${catCents.join('・')} セント）`);
    // とっておいた ドレミの 声（画面からは えらべない）も、高さは けんばんと 同じ
    const cents = await pitchCents('doremi');
    ok(cents.every(c => Math.abs(c) <= 5), `ドレミの 声の 高さも 同じ（ずれ ${cents.join('・')} セント）`);
    ok(JSON.stringify(await page.evaluate(() => [60, 62, 64, 65, 67, 69, 71, 61].map(m => TamaSing.syllableOf(m)))) === '["ど","れ","み","ふぁ","そ","ら","し",null]', 'ドレミの ことばは ど・れ・み・ふぁ・そ・ら・し');
    await page.waitForTimeout(800);
    ok((await page.evaluate(() => TamaSing.cache.size)) >= 20, '見えている けんばんの ニャーは さきに つくっておく');
    await page.reload(); await page.waitForTimeout(500);
    ok((await page.textContent('#pianoSound')) === 'おと：ニャー', 'ニャー は おぼえている');
    await page.click('#pianoSound'); await page.waitForTimeout(100);
    ok((await page.textContent('#pianoSound')) === 'おと：ピアノ', 'もう1回 押すと ピアノに もどる');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }
  {
    const { page } = await openPage(browser, 'index.html#/piano');
    ok(await page.isVisible('#homeScreen') && !(await page.isVisible('#pianoScreen')), 'OFF のときは #/piano を開いても さいしょの画面');
    await page.close();
  }

  // 12. くろいけんばん：けんばんの Lv6 を クリアするまでは ひらかない
  {
    const { page, errors } = await openPage(browser, 'index.html#/music', MUSIC_ON);
    ok(await page.$eval('#musicBlack', e => e.classList.contains('locked')), 'くろいけんばんは カギ（けんばんの Lv6 まだ）');
    await page.click('#musicBlack'); await page.waitForTimeout(200);
    ok(await page.evaluate(() => location.hash) === '#/music', 'カギのときは おしても ひらかない');
    ok((await page.textContent('#notification')).includes('Lv6'), '「しろい けんばんの Lv6 を クリアすると ひらくよ」');
    await page.evaluate(() => { location.hash = '#/black'; }); await page.waitForTimeout(300);
    ok(await page.evaluate(() => location.hash) === '#/music' && await page.isVisible('#musicScreen'), '#/black を ひらいても おんがくのへやへ');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // くろいけんばんの データの 版（js/modes/black.js の dataVersion）。ないと、入れておいた ドロップが はじめに 消える
  const blackOpen = { ...MUSIC_ON, 'tamadoro.black.dataVersion': '2', keys_coins_7: JSON.stringify([{ image: '/img/Pmaru.png' }]) };
  const blackAll = { ...blackOpen };
  for (let l = 1; l <= 5; l++) blackAll[`black_coins_${l}`] = JSON.stringify(Array(5).fill({ image: '/img/Lmaru.png' }));

  // いまの問題を ぜんぶ正解する（「ド♯ ＝ ？♭」は ボタンで）
  //   かえりちは 出た 問題の じゅんばん（'press'・'name'。もういちどの 問題は うしろに *）
  async function answerAllBlack(page) {
    const order = [];
    let last = null;
    for (let guard = 0; guard < 600; guard++) {
      const s = await page.evaluate(() => {
        const r = keysLesson.run;
        if (!r || r.finished) return { done: true };
        if (!r.accepting || !r.problem) return { wait: true };
        const id = `${r.index}/${r.isReview}/${r.reviewQueue.length}`;
        const tag = (r.problem.type || 'press') + (r.isReview ? '*' : '');
        return r.problem.type === 'name' ? { step: r.problem.answerStep, id, tag } : { midi: r.problem.notes[r.pos], id, tag };
      });
      if (s.done) return order;
      if (s.id && s.id !== last) { order.push(s.tag); last = s.id; }
      if (s.wait) { await page.waitForTimeout(150); continue; }
      if (s.step !== undefined) await page.click(`#keysAnswers .keys-answer[data-step="${s.step}"]`);
      else await pressKey(page, s.midi);
      await page.waitForTimeout(40);
    }
    return order;
  }

  // 12b. くろいけんばんを 作りなおした（版 2）：まえの 版の ドロップは 消える
  {
    const old = { ...MUSIC_ON, keys_coins_7: JSON.stringify([{ image: '/img/Pmaru.png' }]), black_coins_5: JSON.stringify(Array(3).fill({ image: '/img/Smaru.png' })) };
    const { page, errors } = await openPage(browser, 'index.html#/black', old);
    const left = await page.evaluate(() => ({ coins: localStorage.getItem('black_coins_5'), version: localStorage.getItem('tamadoro.black.dataVersion') }));
    ok(left.coins === null && left.version === '2', `まえの 版の ドロップは 消えて 版 2 に（${JSON.stringify(left)}）`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 13. くろいけんばん Lv1 ♯：もとの音を ふちどりして ↗。正解すると 2つの名前
  {
    const { page, errors } = await openPage(browser, 'index.html#/music', blackOpen);
    ok(!(await page.$eval('#musicBlack', e => e.classList.contains('locked'))), 'けんばんの Lv6 の ドロップが あれば ひらく');
    await page.click('#musicBlack'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => location.hash) === '#/black' && await page.isVisible('#openingScreen .title-black'), 'タイトルは「タマのくろいけんばんドロップス」');
    ok((await page.$$('.select-level-buttons button')).length === 6, 'レベルは 6こ（Lv1〜6）');
    ok(!(await page.textContent('#openingScreen')).includes('オニ'), '「オニ」という 名前は つかわない');
    await page.click('#level1'); await page.waitForTimeout(300);
    const deck = await page.evaluate(() => keysLesson.run.deck.map(p => p.key));
    ok(deck.length === 10 && deck.every(k => k.endsWith('♯')), `Lv1 は ♯ だけ 10もん（${deck.join(' ')}）`);
    const g = await page.evaluate(() => {
      const p = keysLesson.run.problem;
      const key = document.querySelector('#keysKeyboard .tk-guide');
      return { base: p.guide.base, guided: key && Number(key.dataset.midi), arrow: key && key.querySelector('.tk-arrow').textContent, midi: p.notes[0] };
    });
    ok(g.guided === g.base && g.arrow === '↗' && g.midi === g.base + 1, `もとの音を ふちどりして ↗（${JSON.stringify(g)}）`);
    ok(await page.$eval('#keysKeyboard .tk-arrow', e => e.className) === 'tk-arrow up right', '矢印は 黒いけんばんの すぐ下（up right）');
    // もとの音（白いけんばん）を おすのは「おしい！」：まちがいに しない
    await pressKey(page, g.base); await page.waitForTimeout(100);
    const name = await page.evaluate(() => keysLesson.run.problem.names[0]);
    ok(await page.evaluate(() => problemState.mistakeCount) === 0, 'もとの音を おしても まちがいに しない');
    const near = await page.textContent('#keysMessage');
    ok(near.startsWith('おしい！') && near.includes(`${name}は その すぐ みぎどなり`), `「おしい！ そこが …」（${near}）`);
    ok((await page.textContent(`#keysKeyboard .tk-balloon[data-midi="${g.base}"]`)).startsWith('そこが '), 'けんばんの 上に「そこが レ！」');
    // まちがい：2つ となりの 白いけんばん
    await pressKey(page, g.base + 2); await page.waitForTimeout(100);
    ok(await page.evaluate(() => problemState.mistakes[0].correct) === name, `まちがいの せいかいは ♯の名前（${name}）`);
    await pressKey(page, g.midi); await page.waitForTimeout(100);
    const balloon = await page.textContent(`#keysKeyboard .tk-balloon[data-midi="${g.midi}"]`);
    ok(balloon.includes('♯／') && balloon.includes('♭'), `正解すると 2つの名前（${balloon}）`);
    await answerAllBlack(page);
    await page.waitForTimeout(400);
    ok(await page.$eval('#completionModal', e => e.style.display) === 'flex' && await page.textContent('#modalTitle') === 'Lv1 ♯、クリア！', 'Lv1 クリア');
    const stats = await page.evaluate(() => History.getStats('black'));
    ok(stats['ド♯'] && stats['ド♯'].n >= 2 && !stats['レ♭'], '♯の名前ごとに きろく（2かいずつ 出る）');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 14. くろいけんばん Lv2 ♭：←
  {
    const { page, errors } = await openPage(browser, 'index.html#/black', blackAll);
    await page.click('#level2'); await page.waitForTimeout(300);
    const deck = await page.evaluate(() => keysLesson.run.deck.map(p => p.key));
    ok(deck.length === 10 && deck.every(k => k.endsWith('♭')), 'Lv2 は ♭ だけ 10もん');
    const g = await page.evaluate(() => {
      const p = keysLesson.run.problem;
      const key = document.querySelector('#keysKeyboard .tk-guide');
      return { base: p.guide.base, guided: Number(key.dataset.midi), arrow: key.querySelector('.tk-arrow').textContent, midi: p.notes[0] };
    });
    ok(g.guided === g.base && g.arrow === '↖' && g.midi === g.base - 1, `もとの音を ふちどりして ↖（${JSON.stringify(g)}）`);
    await page.click('#keysScreen .returnButton'); await page.waitForTimeout(300);
    await page.click('#level3'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => keysLesson.run.deck.length) === 16 && (await page.$$('#keysKeyboard .tk-guide')).length === 0, 'Lv3 は 16もん・矢印なし');
    ok((await page.$$('#keysKeyboard .tk-label')).length === 7, 'Lv3 は 白いけんばんの 名前が のこる（ド〜シ）');
    // せまい 画面では、つかわない けんばんを 見せない（ド〜シ の 7こ）
    await page.click('#keysScreen .returnButton'); await page.waitForTimeout(300);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click('#level3'); await page.waitForTimeout(300);
    const narrow = await page.evaluate(() => ({ whites: document.querySelectorAll('#keysKeyboard .tk-white-key').length, dim: document.querySelectorAll('#keysKeyboard .tk-dim').length }));
    ok(narrow.whites === 7 && narrow.dim === 0, `せまい 画面は ド〜シ だけ（${JSON.stringify(narrow)}）`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 15. くろいけんばん Lv4：「ド♯ ＝ ？♭」を ボタンで
  {
    const { page, errors } = await openPage(browser, 'index.html#/black', blackAll);
    await page.click('#level4'); await page.waitForTimeout(300);
    const p = await page.evaluate(() => { const p = keysLesson.run.problem; return { given: p.given, answer: p.answer, step: p.answerStep, acc: p.accidental, midi: p.notes[0] }; });
    const buttons = await page.$$eval('#keysAnswers .keys-answer', l => l.map(b => b.textContent));
    ok(buttons.length === 5 && !buttons.some(b => /^(ド♭|ファ♭|ミ♯|シ♯)$/.test(b)), `こたえの ボタンは 黒いけんばんの 名前 5こ（${buttons.join(' ')}）`);
    ok(await page.$eval(`#keysAnswers .keys-answer[data-step="${p.step}"]`, e => e.textContent) === p.answer, `ボタンの 名前（${p.answer}）`);
    ok(await page.evaluate(() => TamaNotes.namesOf(keysLesson.run.problem.notes[0]).includes(keysLesson.run.problem.answer)), 'こたえは 同じ けんばんの もうひとつの名前');
    // けんばんを おしても こたえには ならない
    await pressKey(page, p.midi); await page.waitForTimeout(100);
    ok(await page.evaluate(() => keysLesson.run.index === 1 && problemState.mistakeCount === 0), 'Lv4 は けんばんを おしても 鳴るだけ');
    const wrong = await page.$$eval('#keysAnswers .keys-answer', (l, st) => Number(l.find(b => Number(b.dataset.step) !== st).dataset.step), p.step);
    await page.click(`#keysAnswers .keys-answer[data-step="${wrong}"]`); await page.waitForTimeout(100);
    ok(await page.evaluate(() => problemState.mistakeCount) === 1, 'ちがう ボタンは まちがい');
    await page.click(`#keysAnswers .keys-answer[data-step="${p.step}"]`); await page.waitForTimeout(100);
    ok(await page.$eval('#keysCards .keys-question svg', e => e.getAttribute('aria-label')) === p.answer, '？が こたえに かわる');
    ok((await page.textContent(`#keysKeyboard .tk-balloon[data-midi="${p.midi}"]`)) === `${p.given} ＝ ${p.answer}`, 'けんばんの上に「ド♯ ＝ レ♭」');
    await answerAllBlack(page);
    await page.waitForTimeout(400);
    ok(await page.$eval('#completionModal', e => e.style.display) === 'flex', 'Lv4 クリア');
    // まちがえて ざんねん → いちらん
    await page.click('#completionModal >> text=もういちどちょうせん'); await page.waitForTimeout(300);
    for (let i = 0; i < 5; i++) {
      const st = await page.evaluate(() => keysLesson.run.problem.answerStep);
      const ng = await page.$$eval('#keysAnswers .keys-answer', (l, st) => Number(l.find(b => Number(b.dataset.step) !== st).dataset.step), st);
      await page.click(`#keysAnswers .keys-answer[data-step="${ng}"]`); await page.waitForTimeout(80);
    }
    await page.waitForTimeout(200);
    const items = await page.$$eval('#mistakeList li', l => l.map(x => x.textContent));
    ok(items.length === 5 && /^「.[♯♭]? ＝ ？」で .+ を えらんだ 【せいかいは .+】$/.test(items[0].replace('ファ', 'フ')), `まちがいの いちらん：${items[0]}`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  const expectWhite = { 'ミ♯': 65, 'シ♯': 72, 'ファ♭': 64, 'ド♭': 59 };

  // 16. くろいけんばん Lv5：白いけんばんに なる 名前（ミ♯ ＝ ファ など）。はじめの 4もんは 1つずつ 矢印つき
  {
    const { page, errors } = await openPage(browser, 'index.html#/black', blackAll);
    await page.click('#level5'); await page.waitForTimeout(300);
    const deck = await page.evaluate(() => keysLesson.run.deck.map(p => ({ key: p.key, midi: p.notes[0], arrow: !!p.arrow, onWhite: !!p.onWhite })));
    ok(deck.length === 12 && deck.every(p => p.onWhite && expectWhite[p.key] === p.midi), `Lv5 は 白いけんばんに なる 名前 12もん（${deck.map(p => p.key).join(' ')}）`);
    ok(deck.slice(0, 4).map(p => p.key).join(' ') === 'ミ♯ ファ♭ シ♯ ド♭' && deck.slice(0, 4).every(p => p.arrow) && !deck.slice(4).some(p => p.arrow), 'はじめの 4もんは 1つずつ 矢印つき');
    ok(deck.every((p, i) => i === 0 || p.key !== deck[i - 1].key), 'おなじ 問題は つづけて 出ない');
    const g = await page.evaluate(() => {
      const key = document.querySelector('#keysKeyboard .tk-guide');
      return { guided: Number(key.dataset.midi), arrow: key.querySelector('.tk-arrow').textContent, say: document.getElementById('keysMessage').textContent };
    });
    ok(g.guided === 64 && g.arrow === '→' && g.say.includes('くろい けんばんは ないよ'), `ミが ふちどりで →・「ミの すぐ みぎどなりに、くろい けんばんは ないよ」（${JSON.stringify(g)}）`);
    await pressKey(page, 65); await page.waitForTimeout(100);
    ok((await page.textContent('#keysKeyboard .tk-balloon[data-midi="65"]')) === 'ミ♯は ファ！', '正解すると「ミ♯は ファ！」');
    // オクターブは くべつしない：シ♯ は ひくい ほうの ド（60）、ド♭ は たかい ほうの シ（71）でも 正解
    const waitFor = key => page.waitForFunction(k => keysLesson.run.accepting && keysLesson.run.problem.key === k, key);
    await waitFor('ファ♭'); await pressKey(page, 64);
    await waitFor('シ♯'); await pressKey(page, 60); await page.waitForTimeout(100);
    ok((await page.textContent('#keysKeyboard .tk-balloon[data-midi="60"]')) === 'シ♯は ド！', 'シ♯ は どの ドでも 正解（「シ♯は ド！」）');
    await waitFor('ド♭'); await pressKey(page, 71); await page.waitForTimeout(100);
    ok((await page.textContent('#keysKeyboard .tk-balloon[data-midi="71"]')) === 'ド♭は シ！', 'ド♭ は どの シでも 正解');
    ok(await page.evaluate(() => problemState.mistakeCount) === 0, 'オクターブちがいは まちがいに しない');
    await answerAllBlack(page);
    await page.waitForTimeout(400);
    ok(await page.$eval('#completionModal', e => e.style.display) === 'flex', 'Lv5 クリア');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 16b. くろいけんばん Lv6：ぜんぶ まぜる。名前なし（「けんばんの よみかた」で 出せる）
  {
    const { page, errors } = await openPage(browser, 'index.html#/black', blackAll);
    ok(await page.isVisible('#level6'), 'Lv6 が ひらく');
    ok(await page.evaluate(() => [2, 3, 4, 5, 6].every(l => MODES.black.coinsToUnlock(l) === 3)), 'どの レベルも ドロップ 3こで ひらく（Lv6 も）');
    await page.click('#level6'); await page.waitForTimeout(300);
    const deck = await page.evaluate(() => keysLesson.run.deck.map(p => ({ key: p.key, type: p.type || 'press', onWhite: !!p.onWhite, midi: p.notes[0] })));
    ok(deck.length === 20 && deck.filter(p => p.type === 'name').length === 8 && deck.filter(p => p.onWhite).length === 4, 'Lv6 は ♯♭ 8もん・白いけんばんの 名前 4もん・2つの名前 4もん・「ド♭ ＝ ？」4もん');
    ok(deck.slice(0, 12).every(p => p.type === 'press') && deck.slice(12).every(p => p.type === 'name'), '前半 12もんは けんばん、後半 8もんは ボタン');
    const whiteNames = deck.filter(p => p.type === 'name' && !p.key.slice(p.key.indexOf('＝')).match(/[♯♭]/)).map(p => p.key).sort();
    ok(whiteNames.join(' ') === ['ミ♯＝ファ', 'ファ♭＝ミ', 'シ♯＝ド', 'ド♭＝シ'].sort().join(' '), `後半に「ド♭ ＝ シ」など 4もん（${whiteNames.join(' ')}）`);
    ok(new Set(deck.map(p => p.key)).size === 20, `同じ 問題は 出ない（${deck.map(p => p.key).join(' ')}）`);
    const whites = deck.filter(p => p.onWhite);
    ok(whites.every(p => expectWhite[p.key] === p.midi), `白いけんばんに なる（${whites.map(p => `${p.key}=${p.midi}`).join(' ')}）`);
    ok((await page.$$('#keysKeyboard .tk-label')).length === 0 && await page.isVisible('#keysHelp'), '名前なし・「けんばんの よみかた」スイッチ');
    await page.click('#keysHelpCheckbox'); await page.waitForTimeout(100);
    ok((await page.$$('#keysKeyboard .tk-label')).length === 9, 'スイッチを ON に すると 名前（ひくいシ〜たかいド）');
    // さいしょの 問題で まちがえる（こたえでも もとの音でもない けんばん）→ その 問題は 後半の まえに もういちど
    const wrong = await page.evaluate(() => {
      const p = keysLesson.run.problem;
      const same = (a, b) => (((a - b) % 12) + 12) % 12 === 0;
      for (let m = 60; m <= 71; m++) if (!same(m, p.notes[0]) && !same(m, p.guide.base)) return m;
    });
    await pressKey(page, wrong); await page.waitForTimeout(100);
    ok(await page.evaluate(() => problemState.mistakeCount) === 1, 'Lv6：まちがい 1かい');
    const order = await answerAllBlack(page);
    const firstName = order.indexOf('name');
    ok(order.length === 21 && order.slice(0, firstName).filter(t => t === 'press*').length === 1 && order.slice(firstName).every(t => t === 'name'),
      `まちがえた けんばんの 問題は 後半（ボタン）の まえに もういちど（${order.join(' ')}）`);
    await page.waitForTimeout(400);
    ok(await page.$eval('#completionModal', e => e.style.display) === 'flex', 'Lv6 クリア');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 16c. くろいけんばん Lv6 の「ド♭ ＝ ？」：♯・♭ なしの ド〜シ の ボタンで こたえる（こたえは シ）
  {
    const { page, errors } = await openPage(browser, 'index.html#/black', blackAll);
    await page.click('#level6'); await page.waitForTimeout(300);
    await page.evaluate(() => { keysLesson.run.problem = keysEnharmonic([0, -1]); keysShowCards(); });
    const buttons = await page.$$eval('#keysAnswers .keys-answer', l => l.map(b => b.textContent));
    ok(buttons.join(' ') === 'ド レ ミ ファ ソ ラ シ', `ボタンは ♯・♭ なしの ド〜シ 7こ（${buttons.join(' ')}）`);
    ok(await page.$eval('#keysCards .keys-question svg', e => e.getAttribute('aria-label')) === '？', 'こたえの カードは「？」だけ');
    await page.click('#keysAnswers .keys-answer[data-step="0"]'); await page.waitForTimeout(100);
    ok(await page.evaluate(() => problemState.mistakes.length === 1 && problemState.mistakes[0].pressed === 'ド' && problemState.mistakes[0].correct === 'シ'), 'ド を えらぶと まちがい（せいかいは シ）');
    await page.click('#keysAnswers .keys-answer[data-step="6"]'); await page.waitForTimeout(100);
    ok(await page.$eval('#keysCards .keys-question svg', e => e.getAttribute('aria-label')) === 'シ', '？が シ に かわる');
    ok((await page.textContent('#keysKeyboard .tk-balloon[data-midi="59"]')) === 'ド♭ ＝ シ', 'けんばんの 上に「ド♭ ＝ シ」');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 17. おんぷよみ：五線の 音符を 読んで けんばんを おす
  {
    const { page, errors } = await openPage(browser, 'index.html#/music', MUSIC_ON);
    await page.click('#musicNotes'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => location.hash) === '#/notes' && await page.isVisible('#openingScreen .title-notes'), 'おんがくのへやから おんぷよみへ（タイトル）');
    ok((await page.$$('.select-level-buttons button')).length === 10, 'おんぷよみの レベルは 10こ（しくみ ＋ Lv1〜Lv8 ＋ マスタークラス）');
    ok(await page.isVisible('#level1') && !(await page.isVisible('#level2')), 'さいしょは しくみ だけ');
    await page.evaluate(() => localStorage.setItem('notes_coins_1', JSON.stringify([{ image: '/img/Lmaru.png' }])));
    await page.reload(); await page.waitForTimeout(500);
    ok(await page.isVisible('#level2'), 'しくみで ドロップを 1こ もらうと Lv1 が ひらく');
    await page.click('#level2'); await page.waitForTimeout(300);
    // Lv1 せんの おだんご：さいしょは 名前つきの お手本（ド・ミ・ソ を 1本の くしに）
    const deck = await page.evaluate(() => keysLesson.run.deck.map(p => (p.dango ? 'D' : '') + p.notes.join(',')));
    ok(deck.length === 13 && deck[0] === 'D60,64,67' && deck.filter(x => x === 'D60,64,67').length === 4
      && ['60', '64', '67'].every(n => deck.filter(x => x === n).length === 3), `お手本 ＋ 1おん 9もん ＋ おだんご 3もん ${JSON.stringify(deck)}`);
    const s = await page.evaluate(() => {
      const heads = [...document.querySelectorAll('#keysCards .staff-note .staff-head')];
      return {
        count: heads.length, ys: heads.map(h => Number(h.getAttribute('cy'))).join(','), want: [60, 64, 67].map(m => TamaStaff.y(m)).join(','),
        xs: new Set(heads.map(h => h.getAttribute('cx'))).size, skewer: document.querySelectorAll('#keysCards .staff-skewer').length,
        names: [...document.querySelectorAll('#keysCards .staff-dango-name')].map(t => t.textContent).join(''),
        clef: !!document.querySelector('#keysCards .staff-clef'), lines: document.querySelectorAll('#keysCards .staff-lines line').length,
      };
    });
    ok(s.count === 3 && s.xs === 1 && s.skewer === 1 && s.ys === s.want && s.names === 'ドミソ' && s.clef && s.lines === 5, `おだんご：1本の くしに ド・ミ・ソ（名前つき）${JSON.stringify(s)}`);
    // おだんごの 色は 音の 色：ドミソ と レファラ は ちがう 色、シは あたらしい 色、たかいドは ドと 同じ
    const colors = await page.evaluate(() => {
      const fill = notes => { const box = document.createElement('div'); box.innerHTML = TamaStaff.svg(notes, { dango: true }); return [...box.querySelectorAll('.staff-head')].map(h => h.style.fill); };
      const [c, e, g, b] = fill([60, 64, 67, 71]);
      const [d, f, a, c5] = fill([62, 65, 69, 72]);
      return { line: [c, e, g], space: [d, f, a], b, c, c5 };
    });
    ok(colors.line.every(x => !colors.space.includes(x)) && new Set([...colors.line, ...colors.space, colors.b]).size === 7 && colors.c5 === colors.c,
      `おだんごの 色：ドミソ と レファラ は ちがう、シは あたらしい 色、たかいドは ドと 同じ ${JSON.stringify(colors)}`);
    ok(await page.$$eval('#keysKeyboard .tk-label', l => l.map(e => e.textContent).join('')) === 'ドレミファソ', 'Lv1 は けんばんに 名前あり');
    const ring = () => page.evaluate(() => { const r = document.querySelector('#keysKeyboard .tk-ring'); return r ? Number(r.parentElement.dataset.midi) : null; });
    ok((await ring()) === 60, 'お手本：ドの けんばんに わっか');
    await pressKey(page, 60); await page.waitForTimeout(80);
    ok((await ring()) === 64 && await page.$eval('#keysCards .staff-note[data-i="1"]', e => e.classList.contains('current')), 'ドを おすと わっかは ミへ（つぎの おだんご）');
    await pressKey(page, 67); await page.waitForTimeout(80);
    ok(await page.evaluate(() => keysLesson.run.pos) === 1, 'おだんごは 下から じゅんばん（とばすと まちがい）');
    await answerAll(page);
    await page.waitForTimeout(400);
    ok(await page.$eval('#completionModal', e => e.style.display) === 'flex' && await page.textContent('#modalTitle') === 'Lv1 せんの おだんご、クリア！', 'おんぷよみ Lv1 クリア');
    const stats = await page.evaluate(() => History.getStats('notes'));
    ok(stats['ド'] && stats['ド'].n >= 3, 'おんぷよみの きろく（ド）');
    ok(await page.evaluate(() => { const def = MODES.notes.levels[2]; return keysDangoDeck(def).every(p => p.chord === 'Dm'); }), 'Lv2 は 1おんの 問題も 和音は Dm だけ');
    // Lv2 あいだの おだんご：レ・ファ・ラ（和音は Dm）
    const lv2 = await page.evaluate(() => { const d = MODES.notes.levels[2]; const g = d.dangos[0]; return { notes: g.notes.join(','), chord: g.chord, dm: TamaSound.CHORDS.Dm.join(','), hint: d.hint, space: g.notes.every(m => !TamaStaff.onLine(m)), line: MODES.notes.levels[1].dangos[0].notes.every(m => TamaStaff.onLine(m)) }; });
    ok(lv2.notes === '62,65,69' && lv2.chord === 'Dm' && lv2.dm === '50,53,57' && lv2.hint.startsWith('せんの あいだの おだんご') && lv2.space && lv2.line,
      `Lv2 は せんの あいだの おだんご（レ・ファ・ラ）、Lv1 は ぜんぶ せんの上 ${JSON.stringify(lv2)}`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 17a. おんぷよみ Lv3 おだんご まぜ・Lv4 おだんごの つづき・Lv6 うえの おと・Lv7 したの おと（もんだいの つくりかた）
  {
    const { page, errors } = await openPage(browser, 'index.html#/', MUSIC_ON);
    const r = await page.evaluate(() => {
      const deck = n => keysDangoDeck(MODES.notes.levels[n]);
      const show = p => (p.dango ? 'D' : '') + p.notes.join(',');
      const out = {};
      [3, 4, 6, 7].forEach(n => {
        const d = deck(n + 0);
        const def = MODES.notes.levels[n];
        out[n] = {
          len: d.length,
          intros: d.filter(p => p.showNames).map(show),
          dangos: [...new Set(d.filter(p => p.dango && !p.showNames).map(show))].sort(),
          singlesInActive: d.filter(p => !p.dango).every(p => p.notes[0] >= def.active[0] && p.notes[0] <= def.active[1]),
          chordsMatch: d.filter(p => !p.dango).every(p => ((def.singleChords || {})[p.notes[0]] || def.dangos.find(g => g.notes.includes(p.notes[0])).chord) === p.chord),
          singleChords: [...new Set(d.filter(p => !p.dango).map(p => `${p.notes[0]}:${p.chord}`))].sort().join(','),
          dangoChords: [...new Set(d.filter(p => p.dango).map(p => p.chord))].sort().join(','),
          label: def.label,
        };
      });
      out.chords = ['Cmaj7', 'Dm7', 'G7'].every(c => Array.isArray(TamaSound.CHORDS[c]));
      out.upper = MODES.notes.levels[6].dangos[0].notes.every(m => TamaStaff.onLine(m)) && MODES.notes.levels[6].dangos[1].notes.every(m => !TamaStaff.onLine(m));
      out.lower = MODES.notes.levels[7].dangos[0].notes.every(m => TamaStaff.onLine(m)) && MODES.notes.levels[7].dangos[1].notes.every(m => !TamaStaff.onLine(m));
      out.lowNames = [57, 59].map(m => TamaNotes.lessonName(m)).join(',');
      return out;
    });
    ok(r[3].label === 'Lv3 おだんご まぜ' && r[3].len === 16 && r[3].intros.length === 0 && r[3].dangos.join('|') === 'D60,64,67|D62,65,69' && r[3].singlesInActive && r[3].chordsMatch,
      `Lv3 おだんご まぜ：ド・ミ・ソ と レ・ファ・ラ（1おん 12 ＋ おだんご 4）${JSON.stringify(r[3])}`);
    ok(r[4].label === 'Lv4 おだんごの つづき' && r[4].len === 18 && r[4].intros.join('|') === 'D60,64,67,71|D62,65,69,72' && r[4].singlesInActive && r.chords,
      `Lv4 おだんごの つづき：4つだま（シ・たかいド）の お手本 2つ ${JSON.stringify(r[4])}`);
    ok(r[4].singleChords === '60:C,62:Dm,64:C,65:Dm,67:C,69:Dm,71:Em,72:C' && r[4].dangoChords === 'Cmaj7,Dm7',
      `Lv4 の 1おんは これまでと 同じ ひびき（C・Dm）、シは Em、たかいドは C。おだんごは Cmaj7・Dm7 ${r[4].singleChords} / ${r[4].dangoChords}`);
    ok(r[6].label === 'Lv6 うえの おと' && r[6].len === 18 && r[6].intros.join('|') === 'D71,74,77|D72,76,79' && r[6].singlesInActive && r[6].chordsMatch && r.upper,
      `Lv6 うえの おと：うえの せんの おだんご・あいだの おだんご ${JSON.stringify(r[6])}`);
    ok(r[7].label === 'Lv7 したの おと' && r[7].len === 22 && r[7].intros.join('|') === 'D57,60,64|D59,62,65' && r[7].singlesInActive && r[7].chordsMatch && r.lower
      && r[7].dangoChords === 'Am,G7' && r.lowNames === 'ひくいラ,ひくいシ',
      `Lv7 したの おと：したの せんの おだんご（ひくいラ・ド・ミ ＝ Am）・あいだの おだんご（ひくいシ・レ・ファ ＝ G7）${JSON.stringify(r[7])}`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 17d. おんぷよみ Lv5：けんばんの よみかた スイッチ／Lv6：あかるい けんばんは 右がわ
  {
    const unlock = { ...MUSIC_ON };
    for (let l = 1; l <= 6; l++) unlock[`notes_coins_${l}`] = JSON.stringify(Array(3).fill({ image: '/img/Lmaru.png' }));
    const { page, errors } = await openPage(browser, 'index.html#/notes', unlock);
    await page.click('#level6'); await page.waitForTimeout(300);
    const labels = () => page.$$eval('#keysKeyboard .tk-label', l => l.map(e => e.textContent).join(''));
    ok(await page.isVisible('#keysHelp') && !(await page.isChecked('#keysHelpCheckbox')) && (await labels()) === '', 'Lv5 は スイッチ OFF（けんばんに 名前なし）');
    await page.click('#keysHelp label'); await page.waitForTimeout(100);
    ok(await page.isChecked('#keysHelpCheckbox') && (await labels()) === 'ドレミファソラシド', 'スイッチ ON で けんばんに 名前');
    await pressKey(page, await expected(page)); await page.waitForTimeout(1000);
    ok((await labels()) === 'ドレミファソラシド', 'つぎの 問題でも 名前は 出たまま');
    await page.click('#keysHelp label'); await page.waitForTimeout(100);
    ok(!(await page.isChecked('#keysHelpCheckbox')) && (await labels()) === '', 'もう1回 おすと OFF（トグル）');
    await page.click('#keysHelp label'); await page.waitForTimeout(100);
    await page.click('#keysScreen .returnButton'); await page.waitForTimeout(300);
    await page.click('#level7'); await page.waitForTimeout(300);
    ok(!(await page.isVisible('#keysHelp')), 'Lv6（名前あり）には スイッチなし');
    const kb = await page.evaluate(() => {
      const keys = [...document.querySelectorAll('#keysKeyboard .tk-white-key')];
      const bright = keys.filter(k => !k.classList.contains('tk-dim'));
      const first = keys.indexOf(bright[0]);
      return { all: keys.length, left: first, right: keys.length - 1 - keys.indexOf(bright[bright.length - 1]), from: keys[0].dataset.midi };
    });
    ok(kb.left > kb.right && kb.left >= 6 && kb.from === '59', `Lv6 は あかるい けんばんが 右がわ（左に くらい けんばん ${kb.left}こ、右に ${kb.right}こ）`);
    // けんばんは 画面の 下。はじめにもどる は まん丸（けんばんに かさなる）で、マウスを のせると のびる
    const layout = await page.evaluate(() => {
      const kb = document.getElementById('keysKeyboard').getBoundingClientRect();
      const back = document.querySelector('#keysScreen .round-return');
      const r = back.getBoundingClientRect();
      return { kbBottom: innerHeight - kb.bottom, kbHeight: kb.height, w: r.width, h: r.height, label: back.getAttribute('aria-label'), over: r.top < kb.bottom && r.bottom > kb.top,
        z: Number(getComputedStyle(back).zIndex) > Number(getComputedStyle(document.getElementById('keysKeyboard')).zIndex) };
    });
    await page.hover('#keysScreen .round-return'); await page.waitForTimeout(500);
    const wide = await page.evaluate(() => document.querySelector('#keysScreen .round-return').getBoundingClientRect().width);
    await page.mouse.move(640, 10); await page.waitForTimeout(400);
    ok(layout.kbBottom <= 10 && layout.kbHeight <= 270 && Math.abs(layout.w - layout.h) < 2 && layout.label === 'はじめにもどる' && layout.over && layout.z && wide > layout.w * 2,
      `けんばんは 画面の 下・はじめにもどる は まん丸で 上に かさなり、マウスで のびる ${JSON.stringify({ ...layout, wide })}`);
    // けんばんの おおきさ（右上の スライダー）：はばも たかさも 同じ わりあい。上の 文字も いっしょに 上下。おぼえておく
    const zoom = async () => page.evaluate(() => { const kb = document.getElementById('keysKeyboard').getBoundingClientRect(); const st = document.querySelector('#keysScreen .keys-stage').getBoundingClientRect();
      return { w: kb.width, h: kb.height, top: kb.top, stage: st.bottom, value: document.getElementById('keysZoom').value }; });
    const z1 = await zoom();
    await page.evaluate(() => { const r = document.getElementById('keysZoom'); r.value = '1.5'; r.dispatchEvent(new Event('input')); });
    const z2 = await zoom();
    ok(z1.value === '1' && Math.abs(z2.w / z1.w - 1.5) < 0.02 && Math.abs(z2.h / z1.h - 1.5) < 0.02 && z2.top < z1.top && Math.abs((z1.top - z1.stage) - (z2.top - z2.stage)) < 2,
      `けんばんの おおきさ：はばも たかさも 1.5ばい、上の 文字も いっしょに 上がる ${JSON.stringify([z1, z2])}`);
    await page.reload(); await page.waitForTimeout(500);
    await page.click('#level7'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => document.getElementById('keysZoom').value === '1.5' && localStorage.getItem('tamadoro.keys.zoom') === '1.5'), 'けんばんの おおきさは おぼえておく');
    await page.evaluate(() => { const r = document.getElementById('keysZoom'); r.value = '1'; r.dispatchEvent(new Event('input')); });
    await page.click('#keysScreen .returnButton'); await page.waitForTimeout(300);
    await page.click('#level6'); await page.waitForTimeout(300);
    ok(!(await page.isChecked('#keysHelpCheckbox')) && (await labels()) === '', 'もう一度 ひらくと スイッチは OFF から');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 17b. おんぷよみ しくみ：せんは 5ほん → ドの ばしょ → のぼる・くだる（せん・あいだ）→ つづけて 読む
  {
    const { page, errors } = await openPage(browser, 'index.html#/notes', MUSIC_ON);
    await page.evaluate(() => {
      window.sung = [];
      const voice = TamaSing.voice.bind(TamaSing);
      TamaSing.voice = (midi, o) => { window.sung.push(`${o && o.kind}${midi}`); return voice(midi, o); };
    });
    await page.click('#level1'); await page.waitForTimeout(300);
    const deck = await page.evaluate(() => keysLesson.run.deck.map(p => p.type || p.notes.join(',')));
    ok(deck.length === 8 && deck[0] === 'lines' && deck[1] === '60' && deck[2] === '60,62,64,65,67,69,71,72' && deck[3] === '72,71,69,67,65,64,62,60', `しくみの ながれ ${JSON.stringify(deck)}`);
    // せんは 5ほん：下から じゅんばんに タッチ
    ok((await page.$$('#keysCards .staff-line-hit')).length === 5 && (await page.$$('#keysCards .staff-note')).length === 0, 'さいしょは せんだけ（タッチできる せん 5ほん）');
    ok((await page.$$('#keysCards .staff-lines line.beckon')).length === 1 && (await page.textContent('#keysCards .staff-line-push')) === 'おしてね', '1ぽんめが 点滅して「おしてね」');
    await page.click('#keysCards .staff-line-hit[data-line="3"]'); await page.waitForTimeout(80);
    ok((await page.$$('#keysCards .staff-lines line.counted')).length === 0 && (await page.textContent('#keysMessage')).includes('1ぽんめは いちばん下'), '下から じゅんばんで ないと かぞえない');
    const counts = [];
    for (const l of [1, 2, 3, 4, 5]) {
      await page.click(`#keysCards .staff-line-hit[data-line="${l}"]`); await page.waitForTimeout(80);
      counts.push((await page.textContent('#keysMessage')).split('！')[0]);
      if (l === 1) ok((await page.$$('#keysCards .staff-lines line.beckon')).length === 0, 'かぞえはじめたら 点滅は おわり');
    }
    ok(counts.join('・') === '1ぽんめ・2ほんめ・3ぼんめ・4ほんめ・5ほんめ', `1ぽんめ・2ほんめ・3ぼんめ・4ほんめ・5ほんめ（${counts.join('・')}）`);
    ok((await page.$$eval('#keysCards .staff-line-number', l => l.map(e => e.textContent).join('・'))) === '5ほんめ・4ほんめ・3ぼんめ・2ほんめ・1ぽんめ', 'せんの よこにも 1ぽんめ〜5ほんめ');
    ok((await page.$$('#keysCards .staff-lines line.counted')).length === 5 && (await page.textContent('#keysMessage')).includes('せんは 5ほん'), 'せんは 5ほん');
    await page.waitForTimeout(2000);
    // ドの ばしょ：みじかい せんが 光る、ふだは「せん」
    const d = await page.evaluate(() => ({ focus: document.querySelectorAll('#keysCards .staff-ledger.focus').length, tag: document.querySelector('#keysCards .staff-tag').textContent, msg: document.getElementById('keysMessage').textContent }));
    ok(d.focus === 1 && d.tag === 'せん' && d.msg.startsWith('ドは'), `ドは 下の みじかい せん ${JSON.stringify(d)}`);
    ok(await page.$eval('#keysKeyboard .tk-key[data-midi="60"]', e => e.classList.contains('tk-beckon') && !!e.querySelector('.tk-ring')) && (await page.$$('#keysKeyboard .tk-ring')).length === 1, 'ドの けんばんに ポワンポワンの わっか');
    // まちがえても しっぱいに ならない
    for (let i = 0; i < 6; i++) { await pressKey(page, 64); await page.waitForTimeout(30); }
    ok(await page.$eval('#mistakeModal', e => e.style.display) !== 'flex' && (await page.textContent('#keysMessage')).includes('ざんねん'), 'まちがえても しっぱいに ならない');
    await pressKey(page, 60); await page.waitForTimeout(60);
    ok((await page.$$('#keysKeyboard .tk-ring')).length === 0 && await page.$eval('#keysCards .staff-note[data-i="0"]', e => e.classList.contains('sparkle')), 'おすと わっかは きえて、音符が キラリン');
    await page.waitForTimeout(1500);
    // のぼる：1つずつ あらわれる。ふだは せん・あいだ を くりかえす
    const up = await page.evaluate(() => ({
      hidden: document.querySelectorAll('#keysCards .staff-note.hidden').length,
      tags: [...document.querySelectorAll('#keysCards .staff-tag')].map(t => t.textContent).join(''),
    }));
    ok(up.hidden === 7 && up.tags === 'せんあいだせんあいだせんあいだせんあいだ', `のぼる：音符は 1つずつ、せん・あいだ ${JSON.stringify(up)}`);
    await pressKey(page, 60); await page.waitForTimeout(80);
    ok((await page.$$('#keysCards .staff-note.hidden')).length === 7 && await page.$eval('#keysCards .staff-note[data-i="0"]', e => e.classList.contains('sparkle')), 'おした 直後は、読んだ 音符が キラリン（つぎは まだ 出ない）');
    await pressKey(page, 62); await page.waitForTimeout(80);
    ok(await page.evaluate(() => keysLesson.run.pos) === 1, 'キラリンの あいだに おしても すすまない');
    await page.waitForTimeout(600);
    ok((await page.$$('#keysCards .staff-note.hidden')).length === 6, 'キラリンの あと、つぎの 音符が あらわれる');
    ok(await page.evaluate(() => TamaStaff.onLine(60) && !TamaStaff.onLine(62) && TamaStaff.onLine(64) && !TamaStaff.onLine(72) && TamaStaff.onLine(71)), 'ド・ミ・シ は せん、レ・たかいド は あいだ');
    ok((await page.evaluate(() => window.sung)).includes('doremi60'), 'けんばんを おすと 名前を うたう');
    await answerAll(page);
    await page.waitForTimeout(400);
    ok(await page.$eval('#completionModal', e => e.style.display) === 'flex' && await page.textContent('#modalTitle') === 'しくみ、クリア！', 'しくみ クリア');
    ok((await page.evaluate(() => Object.keys(History.getStats('notes') || {}))).length === 0, 'しくみは にがての きろくに 入れない');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 17c. レベルの ならびを かえたので、まえの おんぷよみの データは 1回だけ 消す
  {
    const old = { 'tamadoro.music.enabled': 'true', notes_coins_3: JSON.stringify([{ image: '/img/Lmaru.png' }]), notes_level_3_best_time: '12345', keys_coins_2: JSON.stringify([{ image: '/img/Lmaru.png' }]) };
    const { page } = await openPage(browser, 'index.html#/', old);
    const r = await page.evaluate(() => ({ coins: localStorage.getItem('notes_coins_3'), best: localStorage.getItem('notes_level_3_best_time'), keys: localStorage.getItem('keys_coins_2'), ver: localStorage.getItem('tamadoro.notes.dataVersion') }));
    ok(r.coins === null && r.best === null && r.keys !== null && r.ver === '5', `まえの おんぷよみの ドロップ・タイムは 消える（けんばんは そのまま）${JSON.stringify(r)}`);
    await page.evaluate(() => localStorage.setItem('notes_coins_1', JSON.stringify([{ image: '/img/Lmaru.png' }])));
    await page.reload(); await page.waitForTimeout(400);
    ok(await page.evaluate(() => localStorage.getItem('notes_coins_1')) !== null, '2回めからは 消さない');
    await page.close();
  }

  // 17e. 版 2 → 5：メロディは 8 から 9 へ、まえの オニ（9）は いまの オニ（きょくふう 10）へ（ドロップ・きろくは のこす。タイムは 中身が ちがうので つかわない）
  {
    const v2 = { 'tamadoro.music.enabled': 'true', 'tamadoro.notes.dataVersion': '2', notes_coins_1: JSON.stringify([{ image: '/img/Lmaru.png' }]),
      notes_coins_8: JSON.stringify([{ image: '/img/Ymaru.png' }]),
      notes_coins_9: JSON.stringify([{ image: '/img/Smaru.png' }, { image: '/img/Smaru.png' }]), notes_level_9_best_time: '54321',
      'tamadoro.log.v1': JSON.stringify([{ t: 1, mode: 'notes', level: 9, drop: '/img/Smaru.png' }, { t: 2, mode: 'notes', level: 1, drop: '/img/Lmaru.png' }]) };
    const { page } = await openPage(browser, 'index.html#/', v2);
    const r = await page.evaluate(() => ({
      c1: localStorage.getItem('notes_coins_1') !== null, c8: localStorage.getItem('notes_coins_8'), c9: JSON.parse(localStorage.getItem('notes_coins_9') || '[]').map(d => d.image[5]).join(''),
      c10: JSON.parse(localStorage.getItem('notes_coins_10') || '[]').length, c11: localStorage.getItem('notes_coins_11'),
      best: [9, 10].map(l => localStorage.getItem(`notes_level_${l}_best_time`)).join(','), ver: localStorage.getItem('tamadoro.notes.dataVersion'),
      log: History.getLog().filter(e => e.mode === 'notes' && !e.imported).map(e => e.level).join(','),
    }));
    ok(r.c1 && r.c8 === null && r.c9 === 'Y' && r.c10 === 2 && r.c11 === null && r.best === ',' && r.ver === '5' && r.log === '10,1', `版2 の メロディは 9、オニは オニ（きょくふう）へ ${JSON.stringify(r)}`);
    await page.close();
  }

  // 17e2. 版 3 → 5：メロディ 8 → 9、きょくふう 9 → 10、まえの オニ 10 → 10（きょくふうの ドロップに たしあわせる）
  {
    const d = c => JSON.stringify([{ image: `/img/${c}maru.png` }]);
    const v3 = { 'tamadoro.music.enabled': 'true', 'tamadoro.notes.dataVersion': '3', notes_coins_7: d('P'), notes_coins_8: d('Y'), notes_coins_9: d('C'), notes_coins_10: d('S'),
      notes_level_9_best_time: '11111', notes_level_10_best_time: '22222',
      'tamadoro.log.v1': JSON.stringify([8, 9, 10, 7].map((level, t) => ({ t, mode: 'notes', level, drop: '/img/Lmaru.png' }))) };
    const { page } = await openPage(browser, 'index.html#/', v3);
    const r = await page.evaluate(() => ({
      coins: [7, 8, 9, 10, 11].map(l => JSON.parse(localStorage.getItem(`notes_coins_${l}`) || '[]').map(c => c.image[5]).join('') || '-').join(' '),
      best: [9, 10, 11].map(l => localStorage.getItem(`notes_level_${l}_best_time`)).join(','),
      ver: localStorage.getItem('tamadoro.notes.dataVersion'),
      log: History.getLog().filter(e => e.mode === 'notes' && !e.imported).map(e => e.level).join(','),
    }));
    ok(r.coins === 'P - Y CS -' && r.best === ',11111,' && r.ver === '5' && r.log === '9,10,10,7', `版3：きょくふうと まえの オニの ドロップは オニ（きょくふう）に あつまる ${JSON.stringify(r)}`);
    await page.close();
  }

  // 17e3. 版 4 → 5：まえの オニ（11）の ドロップ・きろくは オニ（きょくふう 10）へ たしあわせる。きょくふうの タイムは そのまま
  {
    const v4 = { 'tamadoro.music.enabled': 'true', 'tamadoro.notes.dataVersion': '4',
      notes_coins_9: JSON.stringify([{ image: '/img/Ymaru.png' }]), notes_coins_10: JSON.stringify([{ image: '/img/Cmaru.png' }]),
      notes_coins_11: JSON.stringify([{ image: '/img/Smaru.png' }, { image: '/img/Smaru.png' }]),
      notes_level_10_best_time: '33333', notes_level_11_best_time: '44444',
      'tamadoro.log.v1': JSON.stringify([11, 10, 9].map((level, t) => ({ t, mode: 'notes', level, drop: '/img/Lmaru.png' }))) };
    const { page } = await openPage(browser, 'index.html#/', v4);
    const r = await page.evaluate(() => ({
      coins: [9, 10, 11].map(l => JSON.parse(localStorage.getItem(`notes_coins_${l}`) || '[]').map(c => c.image[5]).join('') || '-').join(' '),
      best: [10, 11].map(l => localStorage.getItem(`notes_level_${l}_best_time`)).join(','),
      ver: localStorage.getItem('tamadoro.notes.dataVersion'),
      log: History.getLog().filter(e => e.mode === 'notes' && !e.imported).map(e => e.level).join(','),
    }));
    ok(r.coins === 'Y CSS -' && r.best === '33333,' && r.ver === '5' && r.log === '10,10,9', `版4：まえの オニの ドロップは オニ（きょくふう）へ ${JSON.stringify(r)}`);
    await page.close();
  }

  // 17f. きょくふう（js/songs.js）：曲調の 表・ノブ・/song
  {
    const { page, errors } = await openPage(browser, 'index.html#/', MUSIC_ON);
    const t = await page.evaluate(() => {
      const S = TamaSongs;
      const bad = [];
      const stats = { nct: 0 };
      // メロディの 性格（系統の melody）
      Object.entries(S.FAMILIES).forEach(([id, f]) => {
        const m = f.melody || {};
        if (!S.CENTERS[m.center] || !S.SPREADS[m.width] || !S.LEAPS[m.leap] || !m.sabi || !Object.keys(m.sabi).every(d => ['up', 'down', 'octave', 'surge'].includes(d))) bad.push(`${id} せいかく`);
      });
      S.STYLES.forEach(st => {
        const tonic = st.key === 'Am' ? 9 : 0;
        if (st.chords.length !== 8) bad.push(`${st.id} 8こ`);
        st.chords.forEach((c, i) => {
          if (!S.parse(c) || !TamaSound.CHORDS[c]) bad.push(`${st.id} ${c}`);
          if (i > 0 && c === st.chords[i - 1]) bad.push(`${st.id} つづく ${c}`);
        });
        if (!S.FAMILIES[st.family]) bad.push(`${st.id} けいとう`);
        // うたう メロディ（js/songs.js の make）の きまり
        const whites = S.scaleWhites(st); // 5音音階の 曲調は その 音だけ（となりも 音階の となり）
        const idx = m => whites.indexOf(m);
        const ch = S.melodyOf(st);
        if (st.scale && (st.scale.length !== 5 || whites.some(m => !st.scale.includes(m % 12)))) bad.push(`${st.id} 音階`);
        for (let k = 0; k < 30; k++) {
          const phrases = S.make(st);
          const flat = [];
          phrases.forEach((ph, b) => {
            if (!ph.rhythm || ph.notes.length !== ph.rhythm.split('').filter(c => c === '●').length) bad.push(`${st.id} リズム`);
            let n = 0;
            ph.rhythm.split('').forEach((mark, beat) => {
              if (mark !== '●') return;
              const restNext = beat === 3 ? (b === 7 || phrases[b + 1].rhythm[0] === '○') : ph.rhythm[beat + 1] === '○';
              flat.push({ m: ph.notes[n], chord: ph.chord, b, must: beat === 0 || beat === 2 || n === 0 || restNext, sabi: ph.sabi });
              n++;
            });
          });
          flat[flat.length - 1].must = true;
          flat.forEach((x, i) => {
            const tone = S.tones(x.chord).includes(x.m % 12);
            if (!(x.m >= 57 && x.m <= 79 && !TamaNotes.isBlack(x.m))) bad.push(`${st.id} はんい`);
            if (!whites.includes(x.m)) bad.push(`${st.id} 音階の そとの 音`);
            if (x.must && !tone) bad.push(`${st.id} つよい拍は 和音の 音`);
            if (!tone) {
              // 和音の そとの 音：となりから きて、となりの 和音の 音へ ぬける（経過音・刺繍音）
              const a = flat[i - 1], c = flat[i + 1];
              const d1 = idx(x.m) - idx(a.m), d2 = idx(c.m) - idx(x.m);
              if (Math.abs(d1) !== 1 || Math.abs(d2) !== 1 || !S.tones(c.chord).includes(c.m % 12)) bad.push(`${st.id} 経過音`);
            }
          });
          const last = flat[flat.length - 1];
          if (last.m % 12 !== tonic || Math.abs(idx(last.m) - idx(flat[flat.length - 2].m)) !== 1) bad.push(`${st.id} おわり`);
          if (phrases[3].notes[phrases[3].notes.length - 1] % 12 === tonic) bad.push(`${st.id} 4小節め`);
          // サビ：5〜6小節めは かならず、7小節めは ときどき。1〜4・8小節めは ちがう
          const dir = phrases[4].sabi;
          if (!dir || phrases[5].sabi !== dir || phrases.slice(0, 4).some(p => p.sabi) || phrases[7].sabi || (phrases[6].sabi && phrases[6].sabi !== dir)) bad.push(`${st.id} サビの ばしょ`);
          const sabi = flat.filter(x => x.sabi).map(x => x.m), others = flat.filter(x => !x.sabi).map(x => x.m);
          if (dir === 'down' ? Math.min(...sabi) >= Math.min(...others) : Math.max(...sabi) <= Math.max(...others)) bad.push(`${st.id} 山（谷）は サビ`);
          if (dir === 'surge') {
            const tops = phrases.filter(p => p.sabi).map(p => Math.max(...p.notes));
            if (tops.some((t, j) => j > 0 && t <= tops[j - 1]) || tops[tops.length - 1] < 77) bad.push(`${st.id} ぐぐぐっと`);
          }
          if (ch.width === 'wide' && !flat.some(x => x.m <= 59 || x.m >= 77)) bad.push(`${st.id} はしの 音`);
          if (!(dir in ch.sabi)) bad.push(`${st.id} サビの むき`);
          stats[dir] = (stats[dir] || 0) + 1;
          stats.nct += flat.filter(x => !S.tones(x.chord).includes(x.m % 12)).length;
        }
      });
      // リズムの パターン：8小節・4拍、4小節めと 8小節めは ●●●○。系統の rhythms は ある リズム
      Object.keys(S.RHYTHMS).forEach(id => {
        const bars = S.rhythmBars(id);
        if (bars.length !== 8 || bars.some(b => !/^[●○]{4}$/.test(b))) bad.push(`${id} 4/4`);
        if (bars[3] !== '●●●○' || bars[7] !== '●●●○') bad.push(`${id} いきつぎ`);
      });
      Object.entries(S.FAMILIES).forEach(([id, f]) => { if (!f.rhythms || !f.rhythms.length || f.rhythms.some(r => !S.RHYTHMS[r])) bad.push(`${id} rhythms`); });
      if (!S.FAMILIES.jazz.rhythms.some(r => S.rhythmBars(r)[0].startsWith('○'))) bad.push('ジャズの はじめの 休符');
      if (S.restsAfter(['○●●●', '●●●○', '●●●○']).join() !== '-1,5,8') bad.push('restsAfter');
      // 日本の 5音音階・沖縄風：ヨナぬき（ドレミソラ）・みんよう（ラドレミソ。空5度の 伴奏）・琉球音階（ドミファソシ）
      const scaleOf = id => (S.STYLES.find(x => x.id === id) || {}).scale || [];
      if (scaleOf('yonanuki').join() !== '0,2,4,7,9' || scaleOf('minyo').join() !== '9,0,2,4,7' || scaleOf('shimauta').join() !== '0,4,5,7,11' || scaleOf('kachashi').join() !== '0,4,5,7,11') bad.push('5音音階');
      if (S.chordNotes('A5').join() !== '45,52' || !S.STYLES.find(x => x.id === 'minyo').chords.every(c => c.endsWith('5'))) bad.push('空5度');
      if (S.FAMILIES.nihon.name !== 'にほん' || S.FAMILIES.okinawa.name !== 'おきなわ') bad.push('にほん・おきなわ');
      // えんそうの ひょうげん：ずれ → ゆれ、つっかえ → ため、まちがえた 音 → かざりの 音
      {
        const ph = S.make(S.STYLES.find(x => x.id === 'komuro'), Math.random, 'genki');
        const grid = [];
        ph.forEach((p, b) => p.rhythm.split('').forEach((m, k) => { if (m === '●') grid.push(b * 4 + k); }));
        const even = grid.map(g => ({ t: g * 800, wrongs: [] }));
        const e0 = S.expressive(ph, even, 0.54);
        if (e0.holds.length || !e0.notes.every((n, i) => Math.abs(n.beat - grid[i]) < 1e-9) || e0.traits.swing !== 'pittari') bad.push('ひょうげん ずれなし');
        const e1 = S.expressive(ph, even.map((x, i) => (i === 5 ? { ...x, t: x.t + 400 } : x)), 0.54);
        const d = e1.notes[5].beat - grid[5];
        if (!(d > 0 && d <= S.RUBATO_MAX) || e1.holds.length) bad.push(`ひょうげん ゆれ ${d}`);
        const e2 = S.expressive(ph, even.map((x, i) => (i >= 10 ? { ...x, t: x.t + 4000 } : x)), 0.54);
        if (e2.holds.length !== 1 || e2.holds[0].before !== 10 || Math.abs(e2.notes[10].beat - grid[10] - 1) > 1e-9 || e2.warp(grid[10]) !== grid[10] + 1 || e2.warp(grid[9]) !== grid[9]) bad.push('ひょうげん ため');
        const target = ph.flatMap(p => p.notes)[3];
        // まちがえた 音（さいごの 2つ）は 正しい 音の ちかくへ（オクターブ ちがいの 音も 5度 いないに よせる）
        const e3 = S.expressive(ph, even.map((x, i) => (i === 3 ? { ...x, wrongs: [target + 5, target - 13, target + 14] } : x)), 0.54);
        if (e3.notes[3].graces.join() !== `${target - 1},${target + 2}` || e3.traits.graces !== 2) bad.push(`ひょうげん かざり ${e3.notes[3].graces}`);
        // 正しい 音と 同じ 音（オクターブ ちがい）は かざりに しない
        if (S.expressive(ph, even.map((x, i) => (i === 3 ? { ...x, wrongs: [target - 12] } : x)), 0.54).notes[3].graces.length) bad.push('ひょうげん かざり 同じ 音');
        const slow = S.expressive(ph, grid.map(g => ({ t: g * 1500, wrongs: [] })), 0.54);
        const fast = S.expressive(ph, grid.map(g => ({ t: g * 500, wrongs: [] })), 0.54);
        if (slow.traits.pace !== 'yuttari' || fast.traits.pace !== 'ikiiki' || !S.traitWords(slow.traits).join().includes('バラード')) bad.push('ひょうげん はやさ');
        if (S.expressive(ph, [], 0.54).notes.some((n, i) => n.beat !== grid[i])) bad.push('ひょうげん きろくなし');
      }
      // 曲調ごとの 音色（けんばん・メロディ／伴奏）は ある 音色
      S.STYLES.forEach(st => { const v = S.soundOf(st); if (![v.melody, v.chord].every(x => x === 'piano' || TamaSound.VOICES[x]) || !S.SOUND_NAMES[v.melody] || !S.SOUND_NAMES[v.chord]) bad.push(`${st.id} 音色`); });
      const used = new Set(S.STYLES.flatMap(st => Object.values(S.soundOf(st))));
      if (!Object.keys(TamaSound.VOICES).every(v => used.has(v))) bad.push('つかわない 音色');
      // はじく 音（pluck）は 伴奏に つかわない（ひびかない）
      S.STYLES.forEach(st => { if (TamaSound.VOICES[S.soundOf(st).chord] && TamaSound.VOICES[S.soundOf(st).chord].pluck) bad.push(`${st.id} 伴奏が はじく 音`); });
      const ids = new Set(S.STYLES.map(s => s.id));
      // ノブ：曲調の weight 0 は 出ない、系統の weight 0 も 出ない
      const komuro = S.STYLES.find(s => s.id === 'komuro');
      komuro.weight = 0;
      S.FAMILIES.jazz.weight = 0;
      let seen = new Set();
      for (let k = 0; k < 2000; k++) seen.add(S.pick().id);
      komuro.weight = 1;
      S.FAMILIES.jazz.weight = 1;
      // おきなわ は ほりゅう（系統の ノブ 0）
      const knob = !seen.has('komuro') && !['twofive', 'junkan', 'minortwofive', 'shimauta', 'kachashi'].some(id => seen.has(id)) && seen.size >= S.STYLES.length - 7
        && S.FAMILIES.okinawa.weight === 0;
      return { bad: [...new Set(bad)], styles: S.STYLES.length, families: Object.keys(S.FAMILIES).length, unique: ids.size === S.STYLES.length, knob, stats };
    });
    ok(t.bad.length === 0 && t.styles >= 25 && t.families >= 12 && t.unique, `曲調 ${t.styles}こ・系統 ${t.families}こ：和音・メロディ・おわりの 音 ${JSON.stringify(t.bad.slice(0, 5))}`);
    ok(t.knob, 'ノブ（weight 0）の 曲調・系統は 出ない');
    ok(t.stats.up > 0 && t.stats.down > 0 && t.stats.octave > 0 && t.stats.surge > 0 && t.stats.surge < t.stats.up / 3 && t.stats.nct > 0,
      `サビの むき：もりあがる・しずむ・とびあがる・ぐぐぐっと（ぐぐぐっとは ときどき）。経過音も 出る ${JSON.stringify(t.stats)}`);
    // /song：Enter で きまる
    await command(page, '/song jaz');
    ok(await page.evaluate(() => TamaSongs.forced()) === null, '/song は Enter まで きまらない');
    await command(page, '/song jazz\n'); await page.waitForTimeout(100);
    const forced = await page.evaluate(() => { const ids = new Set(); for (let k = 0; k < 200; k++) ids.add(TamaSongs.pick().family); return { f: TamaSongs.forced(), fam: [...ids].join() }; });
    ok(forced.f === 'jazz' && forced.fam === 'jazz', `/song jazz で ジャズ風だけ ${JSON.stringify(forced)}`);
    await command(page, '/song komuro\n'); await page.waitForTimeout(100);
    ok(await page.evaluate(() => TamaSongs.pick().id) === 'komuro', '/song komuro で その 曲調だけ');
    await command(page, '/song nai\n'); await page.waitForTimeout(100);
    ok(await page.evaluate(() => TamaSongs.forced()) === 'komuro', 'ない 曲調は きめない');
    await command(page, '/song off\n'); await page.waitForTimeout(100);
    ok(await page.evaluate(() => TamaSongs.forced()) === null, '/song off で もとに もどす');
    // /rhythm：リズムを きめる（どの 系統でも その リズム）
    await command(page, '/rhythm zurashi\n'); await page.waitForTimeout(100);
    const rh = await page.evaluate(() => {
      const ids = new Set(TamaSongs.STYLES.map(st => TamaSongs.pickRhythm(st)));
      const phrases = TamaSongs.make(TamaSongs.STYLES[0]);
      return { f: TamaSongs.forcedRhythm(), ids: [...ids].join(), first: phrases[0].rhythm };
    });
    ok(rh.f === 'zurashi' && rh.ids === 'zurashi' && rh.first === '○●●●', `/rhythm zurashi で ずらす リズム ${JSON.stringify(rh)}`);
    await command(page, '/rhythm nai\n'); await page.waitForTimeout(100);
    ok(await page.evaluate(() => TamaSongs.forcedRhythm()) === 'zurashi', 'ない リズムは きめない');
    await command(page, '/rhythm off\n'); await page.waitForTimeout(100);
    const back = await page.evaluate(() => { const ids = new Set(); for (let k = 0; k < 200; k++) ids.add(TamaSongs.pickRhythm(TamaSongs.STYLES.find(s => s.id === 'komuro'))); return { f: TamaSongs.forcedRhythm(), ids: [...ids].sort().join() }; });
    ok(back.f === null && back.ids === 'genki,hazumu,utau', `/rhythm off で 系統の リズムに もどす ${JSON.stringify(back)}`);
    // /song だけ：一覧から えらぶ（リズムは えらんでも ひらいた まま、曲調で きまって とじる）
    await command(page, '/song\n'); await page.waitForTimeout(200);
    const list = await page.evaluate(() => ({
      open: !!document.getElementById('songPicker'), styles: document.querySelectorAll('#songPicker [data-song]').length,
      rhythms: document.querySelectorAll('#songPicker [data-rhythm]').length, forced: TamaSongs.forced(),
    }));
    ok(list.open && list.styles === 33 + 15 + 1 && list.rhythms === 5 + 1 && list.forced === null, `/song⏎ で 曲調の 一覧 ${JSON.stringify(list)}`);
    await page.click('#songPicker [data-rhythm="setsunai"]'); await page.waitForTimeout(100);
    ok(await page.evaluate(() => TamaSongs.forcedRhythm() === 'setsunai' && !!document.getElementById('songPicker') && document.querySelector('#songPicker [data-rhythm="setsunai"]').classList.contains('on')),
      '一覧：リズムを えらぶ（ひらいた まま）');
    await page.click('#songPicker [data-song="bossa"]'); await page.waitForTimeout(100);
    ok(await page.evaluate(() => TamaSongs.forced() === 'bossa' && !document.getElementById('songPicker')), '一覧：曲調を えらぶと きまって とじる');
    await command(page, '/song\n'); await page.waitForTimeout(200);
    await page.click('#songPicker [data-song="off"]'); await page.waitForTimeout(100);
    await command(page, '/rhythm off\n'); await page.waitForTimeout(100);
    ok(await page.evaluate(() => TamaSongs.forced() === null && TamaSongs.forcedRhythm() === null), '一覧：おまかせに もどす');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 17i. きょくノート（js/song-note.js）：のこした 曲・曲名・ほかの なまえ・きく・けす・きょくふう ずかん
  {
    const { page, errors } = await openPage(browser, 'index.html#/notes', { ...MUSIC_ON });
    ok(await page.isVisible('#goToSongNote'), 'おんぷよみの メニューに「📖 きょくノート」');
    await page.evaluate(() => {
      // ずれの ない きろくで 2曲 のこす（ジャズ と どうよう）
      const fake = (id, rhythm) => {
        const style = TamaSongs.STYLES.find(s => s.id === id);
        const phrases = TamaSongs.make(style, Math.random, rhythm);
        const take = phrases.map(p => p.rhythm).join('').split('').map((m, k) => (m === '●' ? { t: k * 560, wrongs: [] } : null)).filter(x => x);
        return { song: { style, rhythm, phrases }, take };
      };
      TamaSongNote.save(fake('twofive', 'zurashi'));
      TamaSongNote.save(fake('doyo', 'hazumu'));
      TamaSongNote.addFamily('jazz');
    });
    await page.click('#goToSongNote'); await page.waitForTimeout(200);
    const book = await page.evaluate(() => ({
      head: [...document.querySelectorAll('#songNote h3')].map(h => h.textContent).join('|'),
      on: [...document.querySelectorAll('#songNote .zukan-card.on')].map(c => c.textContent.trim()).join(),
      cards: document.querySelectorAll('#songNote .zukan-card').length,
      names: [...document.querySelectorAll('#songNote .note-song-name')].map(n => n.textContent),
      want: TamaSongNote.list().map(e => TamaSongNote.nameOf(e)),
      info: document.querySelector('#songNote .note-song-info').textContent,
    }));
    ok(book.head.includes('ずかん　1 / 14') && book.on === 'ジャズ' && book.cards === 14 && book.head.includes('2きょく'),
      `きょくふう ずかん（あつめた 系統。おやすみ中の おきなわは のせない）${JSON.stringify(book)}`);
    ok(book.names.join() === book.want.join() && book.names[0] !== book.names[1] && book.info.includes('どうよう風') && /^.+の (うた|さんぽ|セレナーデ|メロディ|マーチ|ダンス|ロンド|パレード|バラード|こもりうた|ノクターン|ゆめ)$/.test(book.names[0]),
      `のこした 曲は 新しい じゅん。名前は 系統の ばめん × はやさの 曲の しゅるい ${JSON.stringify(book.names)}`);
    // ほかの なまえ：つぎの こうほへ（なんど ひらいても 同じ 名前）
    await page.click('#songNote [data-rename]'); await page.waitForTimeout(100);
    const renamed = await page.evaluate(() => ({ shown: document.querySelector('#songNote .note-song-name').textContent, saved: TamaSongNote.nameOf(TamaSongNote.list()[0]), seed: TamaSongNote.list()[0].seed }));
    ok(renamed.shown !== book.names[0] && renamed.shown === renamed.saved && renamed.seed === 1, `ほかの なまえ ${JSON.stringify(renamed)}`);
    // ▶ きく → ■ とめる（もういちど おすと とまる）
    const notes = await page.evaluate(() => {
      window.played = 0;
      const note = TamaSound.note.bind(TamaSound);
      TamaSound.note = (m, o) => { if (!o || o.gain === undefined) window.played++; return note(m, o); };
      return TamaSongNote.list()[0].take.length;
    });
    await page.click('#songNote [data-play]'); await page.waitForTimeout(150);
    const playing = await page.evaluate(() => ({ playback: !!keysLesson.playback, text: document.querySelector('#songNote .note-play').textContent, played: window.played }));
    ok(playing.playback && playing.text === '■ とめる' && playing.played === notes, `▶ きく：のこした えんそうが ながれる（${notes}おん）${JSON.stringify(playing)}`);
    await page.click('#songNote [data-play]'); await page.waitForTimeout(100);
    ok(await page.evaluate(() => !keysLesson.playback && document.querySelector('#songNote .note-play').textContent === '▶ きく'), '■ とめる で とまる');
    // けす：1かいめは「ほんとうに けす？」、2かいめで けす
    await page.click('#songNote [data-remove]'); await page.waitForTimeout(100);
    const sure = await page.evaluate(() => ({ text: document.querySelector('#songNote [data-remove]').textContent, n: TamaSongNote.list().length }));
    await page.click('#songNote [data-remove]'); await page.waitForTimeout(100);
    ok(sure.text === 'ほんとうに けす？' && sure.n === 2 && await page.evaluate(() => TamaSongNote.list().length) === 1, `けす（たしかめて から）${JSON.stringify(sure)}`);
    // ノブ：RENAME を false に すると「ほかの なまえ」は 出ない
    await page.evaluate(() => { TamaSongNote.RENAME = false; TamaSongNote.refresh(); });
    ok(await page.evaluate(() => !document.querySelector('#songNote [data-rename]')), 'ノブ RENAME: false で 名前を かえられない');
    // とじる・ほかの 画面へ いくと とじる（ながれていれば とまる）
    await page.click('#songNote [data-play]'); await page.waitForTimeout(100);
    await page.evaluate(() => { location.hash = '#/'; }); await page.waitForTimeout(300);
    ok(await page.evaluate(() => !document.getElementById('songNote') && !keysLesson.playback), 'ほかの 画面へ いくと きょくノートは とじて、とまる');
    await page.evaluate(() => { location.hash = '#/add'; }); await page.waitForTimeout(300);
    ok(!(await page.isVisible('#goToSongNote')), 'ほかの モードには「きょくノート」は 出ない');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 17h. 曲調ごとの 音色（js/sound.js の VOICES）：ぜんぶ 鳴る・こと の 高さ・きょくふう の けんばんと 伴奏・伴奏の 型
  {
    const unlock = { ...MUSIC_ON, 'tamadoro.notes.song': 'hymn' };
    for (let l = 1; l <= 9; l++) unlock[`notes_coins_${l}`] = JSON.stringify(Array(5).fill({ image: '/img/Lmaru.png' }));
    const { page, errors } = await openPage(browser, 'index.html#/notes', unlock);
    const offline = await page.evaluate(async () => {
      // ぜんぶの 音色を 録音用の 音の 時計で 鳴らして、音が 出るか・こと の 高さが あっているか
      const sr = 44100, out = {};
      const save = { ctx: TamaSound.ctx, master: TamaSound.master, live: TamaSound.live };
      for (const voice of Object.keys(TamaSound.VOICES)) {
        const off = new OfflineAudioContext(1, sr, sr);
        TamaSound.ctx = off; TamaSound.master = off.createGain(); TamaSound.master.connect(off.destination); TamaSound.live = () => off;
        TamaSound.note(79, { voice, hold: 0.5 }).release();
        const d = (await off.startRendering()).getChannelData(0);
        out[voice] = Math.max(...d.subarray(0, 20000).map(Math.abs));
        if (voice === 'koto') {
          const seg = d.subarray(3000), per = sr / 784, P = 10;
          let best = -1e9, lagBest = 0;
          for (let lag = P * (per - 2); lag <= P * (per + 2); lag += 0.02) {
            let c = 0; for (let i = 0; i < 6000; i++) { const x = i + lag, a = Math.floor(x), fr = x - a; c += seg[i] * (seg[a] * (1 - fr) + seg[a + 1] * fr); }
            if (c > best) { best = c; lagBest = lag; }
          }
          out.kotoCents = 1200 * Math.log2(per / (lagBest / P));
        }
      }
      Object.assign(TamaSound, save);
      return out;
    });
    const voices = Object.keys(offline).filter(k => k !== 'kotoCents');
    ok(voices.length >= 7 && voices.every(v => offline[v] > 0.01), `音色は ぜんぶ 鳴る ${voices.map(v => `${v}:${offline[v].toFixed(2)}`).join(' ')}`);
    ok(Math.abs(offline.kotoCents) < 5, `こと（はじく 音）の 高さが あう（たかいソで ${offline.kotoCents.toFixed(1)}セント）`);
    // きょうかい風（さんびか）：けんばんも 正解の 和音も オルガン
    await page.click('#level10'); await page.waitForTimeout(300);
    await page.evaluate(() => {
      window.voices = [];
      const note = TamaSound.note.bind(TamaSound);
      TamaSound.note = (m, o = {}) => { window.voices.push(o.voice || 'piano'); return note(m, o); };
    });
    const len = await page.evaluate(() => keysLesson.run.problem.notes.length);
    for (let i = 0; i < len; i++) { await pressKey(page, await expected(page)); await page.waitForTimeout(40); }
    await page.waitForTimeout(400);
    const heard = await page.evaluate(() => ({ style: keysLesson.run.song.style.id, voices: [...new Set(window.voices)].join() }));
    ok(heard.style === 'hymn' && heard.voices === 'organ', `きょくふう の けんばん・伴奏は 曲調の 音色（きょうかい ＝ オルガン）${JSON.stringify(heard)}`);
    // /song の 一覧に 音色と「おやすみ中」
    await command(page, '/song\n'); await page.waitForTimeout(200);
    const pickerText = await page.$eval('#songPicker', e => e.textContent);
    ok(pickerText.includes('♪ オルガン／オルガン・のばす') && pickerText.includes('♪ オルゴール／ピアノ・ズン・チャッ') && pickerText.includes('おきなわ（おやすみ中）'),
      '一覧に 音色と 伴奏の 型（♪ メロディ／伴奏・型）と おきなわ（おやすみ中）');
    await page.click('#songPicker [data-close]'); await page.waitForTimeout(200);
    // 「じぶんの えんそう」の 伴奏は 曲調ごとの 型（TamaSongs.ACCOMPS）
    const accomps = await page.evaluate(() => Object.fromEntries(Object.keys(TamaSongs.FAMILIES).map(f =>
      [f, TamaSongs.accompOf(TamaSongs.STYLES.find(s => s.family === f) || { family: f })])));
    ok(accomps.pops === 'beat' && accomps.rock === 'beat' && accomps.doyo === 'oompah' && accomps.bossa === 'bossa' && accomps.blues === 'shuffle'
      && accomps.game === 'arpeggio' && accomps.church === 'pad' && accomps.classic === 'basic' && accomps.jazz === 'basic',
      `伴奏の 型：ポップス・ロックは 4分で きざむ、どうようは ズン・チャッ、ボサノバ・ブルースは はねる、ゲームは 分散和音、きょうかいは のばす ${JSON.stringify(accomps)}`);
    // 型の とおりに 鳴る（ずれの ない きろくで）。拍の いちを 1小節ごとに しらべる
    const timing = await page.evaluate(() => {
      const run = keysLesson.run;
      const check = (styleId, rhythm) => {
        const style = TamaSongs.STYLES.find(s => s.id === styleId);
        const phrases = TamaSongs.make(style, Math.random, rhythm);
        run.song = { style, rhythm, phrases };
        run.take = phrases.map(p => p.rhythm).join('').split('').map((m, k) => (m === '●' ? { t: k * 600, wrongs: [] } : null)).filter(x => x);
        const beat = 60 / TamaSongs.RHYTHMS[rhythm].tempo;
        const chords = [], basses = [];
        const note = TamaSound.note.bind(TamaSound), chord = TamaSound.chord.bind(TamaSound);
        let inChord = false; // 和音の 中の 音は ベースに かぞえない
        TamaSound.chord = (n, o) => { chords.push(o.when); inChord = true; const r = chord(n, o); inChord = false; return r; };
        TamaSound.note = (m, o) => { if (!inChord && o && o.gain !== undefined && m < 48) basses.push(Math.round(((o.when - 0.3) / beat) * 100) / 100); return note(m, o); };
        keysPlayback();
        keysStopPlayback();
        TamaSound.note = note; TamaSound.chord = chord;
        const inBar = list => [...new Set(list.filter(b => b < 4))].sort((a, b) => a - b).join(' ');
        return { chords: inBar(chords.map(w => Math.round(((w - 0.3) / beat) * 100) / 100)), basses: inBar(basses) };
      };
      return { doyo: check('doyo', 'hazumu'), pops: check('komuro', 'genki'), blues: check('blues', 'genki'), church: check('hymn', 'utau'), classic: check('cadence', 'utau') };
    });
    ok(timing.doyo.basses === '0 2' && timing.doyo.chords === '1 3', `どうよう：ズン（ベース 1・3拍め）・チャッ（和音 2・4拍め）${JSON.stringify(timing.doyo)}`);
    ok(timing.pops.chords === '0 1 2 3' && timing.pops.basses === '0 2', `ポップス：和音を 4分で きざむ ${JSON.stringify(timing.pops)}`);
    ok(timing.blues.chords === '0 1.67 2 3.67' && timing.blues.basses === '0 1 2 3', `ブルース：はねる（うら拍は 3分の2 うしろ）・ベースは あるく ${JSON.stringify(timing.blues)}`);
    ok(timing.church.chords === '0' && timing.church.basses === '0', `きょうかい：1小節 のばす ${JSON.stringify(timing.church)}`);
    ok(timing.classic.chords === '0 2' && timing.classic.basses === '0 2', `ほかの 系統は いままでどおり（1拍め・3拍め）${JSON.stringify(timing.classic)}`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 17g. おんぷよみ マスタークラス きょくふう：8フレーズ れんしゅう → とおし えんそう → じぶんの えんそう → 拍手と ドロップ
  {
    const unlock = { ...MUSIC_ON, 'tamadoro.notes.song': 'komuro', 'tamadoro.notes.rhythm': 'genki' };
    for (let l = 1; l <= 9; l++) unlock[`notes_coins_${l}`] = JSON.stringify(Array(5).fill({ image: '/img/Lmaru.png' }));
    const { page, errors } = await openPage(browser, 'index.html#/notes', unlock);
    await page.click('#level10'); await page.waitForTimeout(300);
    const first = await page.evaluate(() => ({
      deck: keysLesson.run.deck.length, style: keysLesson.run.song.style.id, chords: keysLesson.run.deck.map(p => p.chord).join(','),
      msg: document.getElementById('keysMessage').textContent, chord: document.querySelector('#keysCards .staff-chord').textContent,
    }));
    ok(first.deck === 8 && first.style === 'komuro' && first.chords === 'Am,F,G,C,Am,F,G,C' && first.msg.includes('ポップス風（こむろ しんこう）') && first.msg.includes('1/8') && first.chord === 'Am',
      `Lv9：曲調の 8フレーズを 1つずつ（コード名つき）${JSON.stringify(first)}`);
    ok(await page.isVisible('#keysHelp'), 'Lv9 にも けんばんの よみかた スイッチ');
    ok(await page.evaluate(() => keysLesson.run.deck.every((p, i) => p.say.includes('（サビ）') === !!keysLesson.run.song.phrases[i].sabi) && keysLesson.run.deck[4].say.includes('（サビ）')),
      'れんしゅうの せつめいに「（サビ）」（5小節めから）');
    // 4/4拍子の 1小節：げんきな リズムの 1小節めは ●●●○（音符 3つ・きゅうふ 1つ）
    const bar1 = await page.evaluate(() => ({
      time: document.querySelectorAll('#keysCards .staff-time').length, notes: document.querySelectorAll('#keysCards .staff-note').length,
      rests: document.querySelectorAll('#keysCards .staff-rest').length, rhythm: keysLesson.run.problem.rhythm, msg: document.getElementById('keysMessage').textContent,
    }));
    ok(bar1.time === 1 && bar1.notes === 3 && bar1.rests === 1 && bar1.rhythm === '●●●○' && bar1.msg.includes('きゅうふは おやすみ'),
      `れんしゅうは 4/4拍子の 1小節（4ぶきゅうふ つき）${JSON.stringify(bar1)}`);
    for (let i = 0; i < 2; i++) { await pressKey(page, await expected(page)); await page.waitForTimeout(30); }
    await page.waitForTimeout(400);
    const restBefore = await page.$eval('#keysCards .staff-rest', e => e.classList.contains('on'));
    await pressKey(page, await expected(page)); await page.waitForTimeout(400);
    ok(!restBefore && await page.$eval('#keysCards .staff-rest', e => e.classList.contains('on')), 'さいごの 音を ひくと、きゅうふが 光る（おさなくて いい）');
    // れんしゅうを ぜんぶ こたえる（とおし えんそうが はじまるまで）
    for (let guard = 0; guard < 400; guard++) {
      const st = await page.evaluate(() => { const r = keysLesson.run; return { type: r.problem && r.problem.type, acc: r.accepting, m: r.problem ? r.problem.notes[r.pos] : null }; });
      if (st.type === 'perform') break;
      if (!st.acc || st.m == null) { await page.waitForTimeout(120); continue; }
      await pressKey(page, st.m); await page.waitForTimeout(30);
    }
    await page.waitForTimeout(300);
    const score = await page.evaluate(() => ({
      rows: document.querySelectorAll('#keysCards .score-row').length,
      chords: [...document.querySelectorAll('#keysCards .staff-chord')].map(t => t.textContent).join(','),
      notes: document.querySelectorAll('#keysCards .staff-note').length, want: keysLesson.run.problem.notes.length,
      bars: document.querySelectorAll('#keysCards .staff-bar').length, remain: document.getElementById('keysRemaining').textContent,
    }));
    ok(score.rows === 2 && score.chords === 'Am,F,G,C,Am,F,G,C' && score.notes === score.want && score.notes === 28 && score.bars === 4 + 3 + 2 && score.remain.includes('とおし えんそう') && score.remain.includes('ポップス風') && score.remain.includes('げんきな リズム'),
      `とおし えんそう：ぜんぶの がくふ（2だん・コード名・小節線）${JSON.stringify(score)}`);
    const meter = await page.evaluate(() => ({ time: document.querySelectorAll('#keysCards .staff-time').length, rests: document.querySelectorAll('#keysCards .staff-rest').length }));
    ok(meter.time === 1 && meter.rests === 4, `ぜんぶの がくふは 4/4（はじめに 1つ）・4ぶきゅうふ 4つ ${JSON.stringify(meter)}`);
    const leads = await page.evaluate(() => {
      const by = id => TamaSongs.STYLES.find(s => s.id === id);
      const ids = ['oudou', 'komuro', 'fifties', 'sad', 'twofive', 'yonanuki', 'minyo', 'kachashi'];
      return {
        lead: ids.map(id => `${id}:${keysLeadChord(by(id))}`).join(' '),
        tonic: ['oudou', 'sad', 'yonanuki', 'minyo'].map(id => `${id}:${keysIntroTonic(by(id))}`).join(' '),
        pad: ['oudou', 'twofive', 'fanfare', 'amen', 'cadence', 'blues', 'yonanuki'].map(id => `${id}:${keysPadVoice({ style: by(id) })}`).join(' '),
        registered: ['C7', 'E7', 'G7', 'A7', 'G5', 'D5', 'F5'].every(c => Array.isArray(TamaSound.CHORDS[c])),
      };
    });
    ok(leads.lead === 'oudou:C7 komuro:E7 fifties:G7 sad:E7 twofive:A7 yonanuki:G5 minyo:D5 kachashi:F5' && leads.registered,
      `ひっぱる 和音：はじめの 和音の 5度 上の 7の和音（5音音階の 曲調は 音階の 音だけ）${leads.lead}`);
    ok(leads.tonic === 'oudou:C sad:Am yonanuki:C minyo:A5', `イントロの 1小節めは 主和音（曲の おわりの 和音の ながれに しない）${leads.tonic}`);
    ok(leads.pad === 'oudou:strings twofive:strings fanfare:strings amen:strings cadence:strings blues:organ yonanuki:shakuhachi',
      `まって くれる 伴奏は のびる 音色で、メロディと ちがう もの ${leads.pad}`);
    // イントロ（2小節）：その あいだは うけつけない →「さあ どうぞ！」。2小節めは はじめの 和音へ ひっぱる 和音（Am なら E7）を のばす
    const intro = await page.evaluate(() => {
      window.plays = [];
      const play = keysAccomp.play.bind(keysAccomp);
      keysAccomp.play = c => { window.plays.push(c); return play(c); };
      return { acc: keysLesson.run.accepting, msg: document.getElementById('keysMessage').textContent };
    });
    ok(!intro.acc && intro.msg.includes('イントロ'), `とおし えんそうの まえに イントロ（うけつけない）${JSON.stringify(intro)}`);
    const stage = await page.evaluate(() => {
      const screen = document.getElementById('keysScreen');
      const pile = document.createElement('img'); // つもった ドロップ
      pile.className = 'coin keys-pile';
      document.body.appendChild(pile);
      const front = Number(getComputedStyle(screen.querySelector('.keys-audience')).zIndex) > Number(getComputedStyle(pile).zIndex);
      pile.remove();
      return { on: screen.classList.contains('on-stage'), sway: screen.querySelector('.keys-audience').classList.contains('sway'),
        beat: screen.style.getPropertyValue('--beat'), front };
    });
    ok(stage.front, 'タマは つもった ドロップより 手前');
    ok(stage.on && stage.sway && stage.beat === `${60 / 112}s`, `とおし えんそうは ステージ（まわりが 暗く なって スポットライト。タマが 曲の 拍で ゆれる）${JSON.stringify(stage)}`);
    await page.waitForFunction(() => keysLesson.run.accepting, null, { timeout: 15000 });
    const ready = await page.evaluate(() => ({ msg: document.getElementById('keysMessage').textContent, chord: keysAccomp.chord, plays: window.plays.join() }));
    ok(!ready.msg.includes('さあ どうぞ') && ready.chord === 'E7' && ready.plays === 'E7',
      `はいりの 拍の すこし まえから うけつける（カウントの さいご）。ひっぱる 和音 E7 を のばして まって いる ${JSON.stringify(ready)}`);
    await page.waitForFunction(() => document.getElementById('keysMessage').textContent.includes('さあ どうぞ'), null, { timeout: 3000 });
    ok(await page.evaluate(() => keysAccomp.chord) === 'E7', '「さあ どうぞ！」の あとも、はじめの 和音は まだ 鳴らない（1音めと いっしょに）');
    // 伴奏の 音を きろくする（まって くれる 伴奏：のばす 和音は ストリングス、ベースは ひくい ピアノ。きざまない）
    await page.evaluate(() => {
      window.notes = [];
      const note = TamaSound.note.bind(TamaSound);
      TamaSound.note = (midi, o = {}) => { window.notes.push({ midi, voice: o.voice || 'piano', gain: o.gain }); return note(midi, o); };
      keysLesson.keyboard.sound = () => ({ release() {} }); // けんばんの 音は きろくしない
    });
    // まちがえても とまらない（すすまないだけ）
    // まちがいは 正しい 音の 半音上・全音上（オクターブ ちがいの 同じ 音に ならないように。かざりの 音が 2つ）
    const wrong = await page.evaluate(() => keysLesson.run.problem.notes[0] + 1);
    for (let i = 0; i < 6; i++) { await pressKey(page, i % 2 ? wrong : wrong + 1); await page.waitForTimeout(30); }
    ok(await page.$eval('#mistakeModal', e => e.style.display) !== 'flex' && await page.evaluate(() => keysLesson.run.pos) === 0, 'とおし えんそうは まちがえても とまらない');
    // 1音め：はじめの 和音（Am）が のびる 音色で 鳴って、ねもとの ベース（ひくい ラ）が ドン
    await page.evaluate(() => { window.notes = []; });
    await pressKey(page, await expected(page)); await page.waitForTimeout(60);
    const entry = await page.evaluate(() => ({ chord: keysAccomp.chord, notes: window.notes, pad: keysPadVoice() }));
    const padNotes = entry.notes.filter(n => n.voice === 'strings').map(n => n.midi).join();
    const bass1 = entry.notes.filter(n => n.voice === 'piano').map(n => n.midi).join();
    ok(entry.chord === 'Am' && entry.pad === 'strings' && padNotes === '45,48,52' && bass1 === '33',
      `1音めと いっしょに はじめの 和音（ポップスでも のばす ストリングス）と ねもとの ベース ${JSON.stringify({ padNotes, bass1, chord: entry.chord })}`);
    // 2音め：ベースが 5度で そっと ついてくる。ひかないと なにも 鳴らない（きざまない）
    await page.evaluate(() => { window.notes = []; });
    await pressKey(page, await expected(page)); await page.waitForTimeout(60);
    const bass2 = await page.evaluate(() => window.notes.map(n => `${n.voice}:${n.midi}`).join());
    await page.evaluate(() => { window.notes = []; });
    await page.waitForTimeout(1200);
    const quiet = await page.evaluate(() => window.notes.length);
    ok(bass2 === 'piano:40' && quiet === 0, `ひいた 音に ベースが ついてくる（5度）。ひかない あいだは 鳴らない ${JSON.stringify({ bass2, quiet })}`);
    const total = await page.evaluate(() => keysLesson.run.problem.notes.length);
    // 2小節め まで ひいて、しばらく ひかないと 伴奏は きえる（テストでは 0.3びょう）
    const half = await page.evaluate(() => keysLesson.run.problem.starts[2]);
    const done2 = await page.evaluate(() => keysLesson.run.pos); // うえで 2音 ひいた ぶん
    for (let i = done2; i < half; i++) { await pressKey(page, await expected(page)); await page.waitForTimeout(30); }
    const mid = await page.evaluate(() => keysAccomp.chord);
    await page.evaluate(() => { keysAccomp.idle = 0.3; keysAccomp.poke(); });
    await page.waitForTimeout(600);
    ok(mid === 'F' && await page.evaluate(() => keysAccomp.chord) === null, `伴奏は 小節ごとに つぎの 和音へ。しばらく ひかないと きえる（${mid}）`);
    await page.evaluate(() => {
      keysAccomp.idle = 20;
      window.chords = [];
      const chord = TamaSound.chord.bind(TamaSound);
      TamaSound.chord = (name, o) => { window.chords.push(name); return chord(name, o); };
    });
    for (let i = half; i < total; i++) { await pressKey(page, await expected(page)); await page.waitForTimeout(30); }
    await page.waitForTimeout(150);
    const done = await page.evaluate(() => ({ plays: window.plays.filter((c, i, a) => i === 0 || c !== a[i - 1]).join(), chord: keysAccomp.chord, acc: keysLesson.run.accepting,
      take: keysLesson.run.take.length, wrongs: keysLesson.run.take[0].wrongs.length, msg: document.getElementById('keysMessage').textContent }));
    ok(done.plays === 'E7,Am,F,G,C,Am,F,G,C' && done.chord === null && !done.acc && done.take === total && done.wrongs === 2,
      `フレーズの はじめで その 和音へ。ひいた きろく（まちがえた 音は さいごの 2つ）${JSON.stringify(done)}`);
    ok(await page.evaluate(() => document.querySelector('#keysScreen .keys-audience').classList.contains('clap') && document.getElementById('keysScreen').classList.contains('on-stage')),
      'ひきおわると タマが 拍手（ステージは そのまま）');
    ok(done.msg.includes('えんそう おわり') && /ゆったり|ちょうどいい|いきいき/.test(done.msg) && /ぴったり|ロマンチック/.test(done.msg) && done.msg.includes('かざりの 音'),
      `えんそうの とくちょうを ほめる（ミスでは なく 味）${done.msg}`);
    ok(await page.isVisible('#keysAnswers .listen') && await page.isVisible('#keysAnswers .again') && await page.isVisible('#keysAnswers .another') && await page.isVisible('#keysAnswers .finish')
      && (await page.$$eval('#keysAnswers button', bs => bs.map(b => b.textContent).join())) === 'もういちど きく,この 曲を もういちど,ノートに のこす,べつの 曲,えんそうを おわる',
      'ひきおわったら「もういちど きく」「この 曲を もういちど」「ノートに のこす」「べつの 曲」「えんそうを おわる」');
    ok(await page.evaluate(() => { const sub = document.querySelector('#keysMessage .keys-message-sub'); return !!sub && /ゆれ|ぴったり/.test(sub.textContent) && !document.getElementById('keysMessage').firstChild.textContent.includes('ゆれ'); }),
      'えんそうの とくちょうは 2だんめに');
    // すぐに じぶんの えんそうが ながれる（イントロなし。さいごは アウトロ F → C）
    await page.waitForFunction(() => keysLesson.playback !== null, null, { timeout: 3000 });
    ok((await page.evaluate(() => window.chords.slice(-2).join())) === 'F,C',
      `ひきおわると じぶんの えんそうが ながれる（アウトロは F → C）${await page.evaluate(() => window.chords.slice(-3).join())}`);
    ok(await page.evaluate(() => [...document.querySelectorAll('#keysCards .staff-rest')].every(r => r.classList.contains('on'))), 'とおし えんそうでも きゅうふが 光る');
    // もういちど きく：ながれている とちゅうでも はじめから（メロディ ぜんぶと かざりの 音）
    const notesPlayed = await page.evaluate(() => {
      window.before = keysLesson.playback;
      window.played = 0;
      window.graces = 0;
      const note = TamaSound.note.bind(TamaSound);
      TamaSound.note = (m, o) => { if (!o || o.gain === undefined) window.played++; if (o && o.gain === 0.22) window.graces++; return note(m, o); }; // 和音の 中の 音は かぞえない
      return keysLesson.run.problem.notes.length;
    });
    await page.click('#keysAnswers .listen'); await page.waitForTimeout(150);
    ok(notesPlayed === total && await page.evaluate(() => window.played) === total && await page.evaluate(() => window.graces) === 2
      && await page.evaluate(() => window.before !== null && keysLesson.playback !== null && keysLesson.playback !== window.before) && await page.textContent('#keysAnswers .listen') === 'もういちど きく',
      `もういちど きく：はじめから ながれる（${total}おん ＋ かざりの 音 2こ）${JSON.stringify(await page.evaluate(() => ({ played: window.played, graces: window.graces })))}`);
    await page.evaluate(() => keysStopPlayback());
    // ずれの ない きろくなら 4/4 の マス目 どおり（イントロなし）→ アウトロ
    const grid = await page.evaluate(() => {
      const song = keysLesson.run.song;
      const beat = 60 / TamaSongs.RHYTHMS[song.rhythm].tempo;
      const marks = song.phrases.map(p => p.rhythm).join('').split('');
      keysLesson.run.take = marks.map((m, k) => (m === '●' ? { t: k * 700, wrongs: [] } : null)).filter(x => x);
      const when = [];
      const bars = [];
      const note = TamaSound.note.bind(TamaSound);
      const chord = TamaSound.chord.bind(TamaSound);
      TamaSound.note = (m, o) => { if (o && o.gain === undefined) when.push(o.when); return note(m, o); };
      TamaSound.chord = (n, o) => { bars.push(o.when); return chord(n, o); };
      keysPlayback();
      TamaSound.note = note;
      TamaSound.chord = chord;
      const start = 0.3; // イントロなし
      const want = marks.map((m, k) => (m === '●' ? start + k * beat : null)).filter(t => t !== null);
      const close = (a, b) => a.length === b.length && a.every((t, i) => Math.abs(t - b[i]) < 1e-6);
      const downbeats = song.phrases.map((p, b) => start + b * 4 * beat);
      const has = t => bars.some(w => Math.abs(w - t) < 1e-6);
      return {
        melody: close(when, want), notes: when.length, tempo: TamaSongs.RHYTHMS[song.rhythm].tempo,
        down: downbeats.every(has), noIntro: Math.min(...bars) >= start - 1e-6,
        outro: has(start + 32 * beat) && has(start + 34 * beat), // アウトロ：下属和音 → 主和音
      };
    });
    ok(grid.melody && grid.down && grid.noIntro && grid.outro && grid.tempo === 112, `ずれの ない えんそうは 4/4 の マス目 どおり（イントロなし）→ アウトロ ${JSON.stringify(grid)}`);
    // この 曲を もういちど：ながれている とちゅうでも とめて（音の みちが きれる）、がくふを はじめに もどし、イントロ（カウント）から ひきなおす
    await page.evaluate(() => {
      window.cut = 0;
      const bus = keysLesson.playback.bus;
      if (bus) { const off = bus.disconnect.bind(bus); bus.disconnect = (...a) => { window.cut++; return off(...a); }; }
    });
    await page.click('#keysAnswers .again'); await page.waitForTimeout(200);
    const retry = await page.evaluate(() => ({ playback: keysLesson.playback, cut: window.cut === (TamaSound.context() ? 1 : 0), buttons: document.querySelectorAll('#keysAnswers button').length, pos: keysLesson.run.pos, acc: keysLesson.run.accepting,
      done: document.querySelectorAll('#keysCards .staff-note.done').length, msg: document.getElementById('keysMessage').textContent, take: keysLesson.run.take.length }));
    ok(retry.playback === null && retry.cut && retry.buttons === 0 && retry.pos === 0 && !retry.acc && retry.done === 0 && retry.msg.includes('イントロ') && retry.take === 0,
      `この 曲を もういちど：ながれている じぶんの えんそうを とめて、イントロから ひきなおす ${JSON.stringify(retry)}`);
    await page.waitForFunction(() => keysLesson.run.accepting, null, { timeout: 15000 });
    for (let i = 0; i < total; i++) { await pressKey(page, await expected(page)); await page.waitForTimeout(20); }
    await page.waitForSelector('#keysAnswers .another', { timeout: 5000 });
    ok(await page.evaluate(() => keysLesson.run.take.length) === total, 'もういちど ひいた きろくで ながれる');
    // ノートに のこす：名前を つけて きょくノートへ（ボタンは「のこしたよ！」に なって もう おせない）
    await page.click('#keysAnswers .save'); await page.waitForTimeout(100);
    const saved = await page.evaluate(() => {
      const list = TamaSongNote.list();
      const b = document.querySelector('#keysAnswers .save');
      return { n: list.length, style: list[0] && list[0].style, take: list[0] && list[0].take.length, phrases: list[0] && list[0].phrases.length,
        name: list[0] && TamaSongNote.nameOf(list[0]), msg: document.getElementById('keysMessage').textContent, disabled: b.disabled, text: b.textContent };
    });
    ok(saved.n === 1 && saved.style === 'komuro' && saved.take === total && saved.phrases === 8 && saved.disabled && saved.text === 'のこしたよ！'
      && saved.msg.includes(`「${saved.name}」を きょくノートに のこしたよ`), `ノートに のこす ${JSON.stringify(saved)}`);
    // べつの 曲：じぶんの えんそうを とめて 拍手 → ごほうびの ドロップ（クリアの 画面は 出さない）→ べつの 曲で はじめから
    await page.waitForFunction(() => keysLesson.playback !== null, null, { timeout: 3000 });
    const before = await page.evaluate(() => {
      TamaSound.APPLAUSE_SECONDS = 0.4; // テストでは みじかく
      window.applause = 0;
      const applause = TamaSound.applause.bind(TamaSound);
      TamaSound.applause = o => { window.applause++; return applause(o); };
      window.firstSong = keysLesson.run.song;
      return { coins: TamaStore.getCoins(10).length, history: History.getLog().length };
    });
    await page.click('#keysAnswers .another'); await page.waitForTimeout(150);
    const cheering = await page.evaluate(() => ({ playback: keysLesson.playback, applause: window.applause, buttons: document.querySelectorAll('#keysAnswers button').length,
      msg: document.getElementById('keysMessage').textContent, coins: TamaStore.getCoins(10).length }));
    ok(cheering.playback === null && cheering.applause === 1 && cheering.buttons === 0 && cheering.msg.includes('パチパチ') && cheering.coins === before.coins,
      `べつの 曲：じぶんの えんそうを とめて、まず 拍手（ドロップは まだ）${JSON.stringify(cheering)}`);
    await page.waitForTimeout(600);
    const dropped = await page.evaluate(() => ({ coins: TamaStore.getCoins(10).length, flying: document.querySelectorAll('.reward-coin').length, history: History.getLog().length,
      modal: document.getElementById('completionModal').style.display }));
    ok(dropped.coins === before.coins + 1 && dropped.history === before.history + 1 && dropped.modal !== 'flex',
      `拍手の あと ごほうびの ドロップ。クリアの 画面は 出ない ${JSON.stringify(dropped)}`);
    const zukan = await page.evaluate(() => ({ families: TamaSongNote.families().join(), drop: TamaStore.getCoins(10).slice(-1)[0].image }));
    ok(cheering.msg.includes('はじめての ポップス風！ ずかんに のったよ') && zukan.families === 'pops' && zukan.drop === '/img/Gmaru.png',
      `はじめての 系統は ずかんに のって、ごほうびの ドロップは 金 ${JSON.stringify(zukan)}`);
    await page.waitForTimeout(1600);
    const next = await page.evaluate(() => ({ newSong: keysLesson.run.song !== window.firstSong, index: keysLesson.run.index, performed: keysLesson.run.performed,
      coins: document.querySelectorAll('.reward-coin').length, modal: document.getElementById('completionModal').style.display,
      screen: document.getElementById('keysScreen').style.display, msg: document.getElementById('keysMessage').textContent }));
    ok(await page.evaluate(() => !document.getElementById('keysScreen').classList.contains('on-stage')), 'べつの 曲の れんしゅうでは ステージの 明かりが もどる');
    ok(next.newSong && next.index === 1 && !next.performed && next.coins === before.coins + 1 && next.modal !== 'flex' && next.screen !== 'none' && next.msg.includes('1/8'),
      `ドロップの あと、べつの 曲で マスタークラスを はじめから ${JSON.stringify(next)}`);
    // えんそうを おわる：拍手 → ごほうびの ドロップ → レベルを えらぶ 画面へ（れんしゅうは とばして とおし えんそうから）
    await page.evaluate(() => { const r = keysLesson.run; r.index = r.deck.length; keysNextProblem(); });
    await page.waitForFunction(() => keysLesson.run.accepting, null, { timeout: 15000 });
    const total2 = await page.evaluate(() => keysLesson.run.problem.notes.length);
    for (let i = 0; i < total2; i++) { await pressKey(page, await expected(page)); await page.waitForTimeout(20); }
    await page.waitForSelector('#keysAnswers .finish', { timeout: 5000 });
    await page.click('#keysAnswers .finish'); await page.waitForTimeout(150);
    ok(await page.evaluate(() => window.applause === 2 && keysLesson.playback === null && document.getElementById('keysScreen').style.display !== 'none'),
      'えんそうを おわる：まず 拍手');
    await page.waitForTimeout(2200);
    const menu = await page.evaluate(() => ({ coins: TamaStore.getCoins(10).length, opening: document.getElementById('openingScreen').style.display,
      keys: document.getElementById('keysScreen').style.display, modal: document.getElementById('completionModal').style.display, run: keysLesson.run }));
    ok(menu.coins === before.coins + 2 && menu.opening === 'block' && menu.keys === 'none' && menu.modal !== 'flex' && menu.run === null,
      `拍手と ドロップの あと、レベルを えらぶ 画面へ（クリアの 画面は 出ない）${JSON.stringify(menu)}`);
    // ながれている とちゅうで ほかの 画面へ いっても 止まる
    await page.click('#level10'); await page.waitForTimeout(300);
    await page.evaluate(() => {
      const song = keysLesson.run.song;
      keysLesson.run.take = song.phrases.map(p => p.rhythm).join('').split('').map((m, k) => (m === '●' ? { t: k * 700, wrongs: [] } : null)).filter(x => x);
      keysPlayback();
    });
    const playing = await page.evaluate(() => keysLesson.playback !== null);
    await page.evaluate(() => { location.hash = '#/'; }); await page.waitForTimeout(300);
    ok(playing && await page.evaluate(() => keysLesson.playback === null && keysAccomp.bus === null && keysAccomp.chord === null), 'ほかの 画面へ いくと、じぶんの えんそうが 止まる（伴奏の 音の みちも きれる）');
    // Lv9 で /song⏎ → 曲調を えらぶと、その 曲で はじめから
    await page.evaluate(() => { location.hash = '#/notes'; }); await page.waitForTimeout(400);
    await page.click('#level10'); await page.waitForTimeout(300);
    await pressKey(page, await expected(page)); await page.waitForTimeout(30);
    await command(page, '/song\n'); await page.waitForTimeout(200);
    await page.click('#songPicker [data-song="cadence"]'); await page.waitForTimeout(400);
    const again = await page.evaluate(() => ({ style: keysLesson.run.song.style.id, rhythm: keysLesson.run.song.rhythm, index: keysLesson.run.index, pos: keysLesson.run.pos }));
    ok(again.style === 'cadence' && again.rhythm === 'genki' && again.index === 1 && again.pos === 0, `Lv9 で 曲調を えらぶと その 曲で はじめから ${JSON.stringify(again)}`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 18. 五線の 高さ・加線
  {
    const { page } = await openPage(browser, 'index.html#/', MUSIC_ON);
    const r = await page.evaluate(() => ({
      e4: TamaStaff.y(64), c4: TamaStaff.y(60), b4: TamaStaff.y(71), f5: TamaStaff.y(77), g5: TamaStaff.y(79),
      c4l: TamaStaff.ledgers(TamaStaff.y(60)), d4l: TamaStaff.ledgers(TamaStaff.y(62)), a5l: TamaStaff.ledgers(TamaStaff.y(81)), g5l: TamaStaff.ledgers(TamaStaff.y(79)), b3l: TamaStaff.ledgers(TamaStaff.y(59)), a3l: TamaStaff.ledgers(TamaStaff.y(57)), b3y: TamaStaff.y(59), a3y: TamaStaff.y(57),
    }));
    ok(r.e4 === 180 && r.b4 === 140 && r.f5 === 100 && r.c4 === 200 && r.g5 === 90, `ミは いちばん下の せん、シは まんなか、ファは いちばん上 ${JSON.stringify(r)}`);
    ok(r.c4l.join() === '200' && r.d4l.length === 0 && r.a5l.join() === '80' && r.g5l.length === 0, 'ドと 上のラ だけ みじかい せん（加線）');
    ok(r.b3l.join() === '200' && r.a3l.join() === '200,220' && r.b3y === 210 && r.a3y === 220, `ひくいシは ドの せんに ぶらさがり、ひくいラは 2本めの みじかい せんの 上 ${JSON.stringify([r.b3l, r.a3l, r.b3y, r.a3y])}`);
    await page.close();
  }

  // 19. おんぷよみ Lv8 メロディ・オニ（きょくふう）
  {
    const unlockNotes = { ...MUSIC_ON };
    for (let l = 1; l <= 10; l++) unlockNotes[`notes_coins_${l}`] = JSON.stringify(Array(5).fill({ image: '/img/Lmaru.png' }));
    const { page, errors } = await openPage(browser, 'index.html#/notes', unlockNotes);
    await page.click('#level9'); await page.waitForTimeout(300);
    const n = await page.evaluate(() => keysLesson.run.problem.notes.length);
    ok((await page.$$('#keysCards .staff-note')).length === n && await page.$eval('#keysCards .staff-note[data-i="0"]', e => e.classList.contains('current')), 'メロディは 1つの 五線に ならぶ（さいしょが いま）');
    await pressKey(page, await expected(page)); await page.waitForTimeout(100);
    ok(await page.$eval('#keysCards .staff-note[data-i="0"]', e => e.classList.contains('done')) && await page.$eval('#keysCards .staff-note[data-i="1"]', e => e.classList.contains('current')), '読んだ 音符は みどり、つぎが いま');
    // 4/4拍子の 1小節：3おんは ●●●○、4おんは ●●●●。拍の かず 1・2・3・4。はじめての きゅうふで せつめい
    const bars = await page.evaluate(() => keysLesson.run.deck.map(p => `${p.notes.length}:${p.rhythm}:${p.rests.join()}:${p.counts}`));
    ok(bars.every(b => /^3:●●●○:2:true$|^4:●●●●::true$/.test(b)), `Lv8 メロディは 4/4 の 1小節（3おんは ●●●○）${bars.join(' ')}`);
    const firstRest = await page.evaluate(() => keysLesson.run.deck.findIndex(p => p.rests.length));
    const says = await page.evaluate(() => keysLesson.run.deck.filter(p => p.rests.length).map(p => p.say));
    ok(firstRest >= 0 && says[0].includes('4ぶきゅうふ') && says.slice(1).every(t => t.includes('おやすみ') && !t.includes('4ぶきゅうふ')), `はじめての きゅうふで せつめい ${says.slice(0, 2).join(' / ')}`);
    // きゅうふの ある 問題を 出して、ぜんぶ ひくと きゅうふと「4」が 光る
    await page.evaluate(() => { const r = keysLesson.run; const p = r.deck.find(q => q.rests.length); r.deck.splice(r.index, 0, p); r.accepting = false; keysNextProblem(); });
    await page.waitForTimeout(200);
    const shown = await page.evaluate(() => ({ time: document.querySelectorAll('#keysCards .staff-time').length, rests: document.querySelectorAll('#keysCards .staff-rest').length,
      counts: [...document.querySelectorAll('#keysCards .staff-count')].map(t => t.textContent + (t.classList.contains('rest') ? 'r' : '')).join(',') }));
    ok(shown.time === 1 && shown.rests === 1 && shown.counts === '1,2,3,4r', `4/4・きゅうふ・拍の かず ${JSON.stringify(shown)}`);
    for (let j = 0; j < 3; j++) { await pressKey(page, await expected(page)); await page.waitForTimeout(40); }
    await page.waitForTimeout(400);
    ok(await page.evaluate(() => document.querySelector('#keysCards .staff-rest').classList.contains('on') && document.querySelector('#keysCards [data-rc="0"]').classList.contains('on')),
      'さいごの 音を ひくと きゅうふと「4」が 光る（おさなくて いい）');
    // オニは きょくふう（マスタークラス）。Lv8 の ドロップ 5こで ひらく。ドリルの オニは もう ない
    await page.click('#keysScreen .returnButton'); await page.waitForTimeout(300);
    const oni = await page.evaluate(() => ({ label: document.getElementById('level10').textContent, eleven: !!document.getElementById('level11'), visible: getComputedStyle(document.getElementById('level10')).display !== 'none',
      style: MODES.notes.levels[9].style, drop: MODES.notes.levels[9].drop, need: MODES.notes.coinsToUnlock(10), drill: MODES.notes.levels.some(l => l.style === 'oni') }));
    ok(oni.label === 'マスタークラス' && !oni.eleven && oni.visible && oni.style === 'song' && oni.drop === 'S' && oni.need === 5 && !oni.drill,
      `マスタークラス ＝ きょくふう（Lv8 の ドロップ 5こで ひらく。「オニ」は つかわない）${JSON.stringify(oni)}`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 19b. おんぷよみ Lv8：とびはねる メロディと 和音の かわりかた（けんばんの Lv7 は もとの まま）
  {
    const { page, errors } = await openPage(browser, 'index.html#/', MUSIC_ON);
    const r = await page.evaluate(() => {
      const out = { leapAll: true, range: true, noRepeat: true, slots: true, fm: true, chordsExist: true, fmSeen: 0, amSeen: 0, c7Seen: 0, lowSeen: 0 };
      for (let k = 0; k < 300; k++) {
        const deck = keysPhraseDeck(8, 'leap');
        const chords = deck.map(p => p.chord);
        deck.forEach(p => {
          const jumps = p.notes.slice(1).map((m, i) => Math.abs(m - p.notes[i]));
          if (!jumps.some(j => j >= 3)) out.leapAll = false;
          if (!p.notes.every(m => m >= 57 && m <= 72 && !TamaNotes.isBlack(m))) out.range = false;
          if (p.notes.some(m => m < 60)) out.lowSeen++;
          if (p.chord === 'Fm' && !p.notes.every(m => m % 12 === 5 || m % 12 === 0)) out.fm = false;
          if (!TamaSound.CHORDS[p.chord]) out.chordsExist = false;
        });
        if (chords.some((c, i) => i > 0 && c === chords[i - 1])) out.noRepeat = false;
        if (chords[0] !== 'C' || chords[1] !== 'F' || chords[5] !== 'F' || chords[3] !== 'C' || chords[7] !== 'C'
          || !['Am', 'C7'].includes(chords[4]) || !['G', 'G7', 'Fm'].includes(chords[2]) || !['G', 'G7', 'Fm'].includes(chords[6])) out.slots = false;
        if (deck[3].notes[2] % 12 !== 0 || deck[7].notes[2] % 12 !== 0) out.slots = false; // C の おわりは ド
        out.fmSeen += chords.filter(c => c === 'Fm').length;
        out.amSeen += chords.filter(c => c === 'Am').length;
        out.c7Seen += chords.filter(c => c === 'C7').length;
      }
      const keysDeck = keysPhraseDeck(8);
      out.keysSame = keysDeck.every((p, i) => (['C', 'F', ['G', 'G7'], 'C'][i % 4]).includes(p.chord)) && keysDeck.every(p => Object.values(KEYS_PHRASES).flat().some(q => q.join() === p.notes.join()));
      out.notesDef = MODES.notes.levels[8].melody === 'leap' && MODES.notes.levels.filter(l => l.melody === 'leap').length === 1 && !MODES.keys.levels[7].melody;
      return out;
    });
    ok(r.leapAll && r.range && r.lowSeen > 0, `どの メロディにも 3度より 大きい とび（ひくいラ〜たかいド の 白いけんばん。ひくい 音も 出る）${JSON.stringify(r)}`);
    ok(r.noRepeat && r.slots, '同じ 和音は つづかない（C の つぎの C は Am か C7、G の ところは G・G7・Fm、C は ドで おわる）');
    ok(r.fm && r.fmSeen > 0 && r.amSeen > 0 && r.c7Seen > 0 && r.chordsExist, `Fm の メロディは ファ と ド だけ。Am・C7・Fm も 出る（Fm ${r.fmSeen}・Am ${r.amSeen}・C7 ${r.c7Seen}）`);
    ok(r.keysSame && r.notesDef, 'けんばんの Lv7 は もとの メロディ（おんぷよみの Lv8・オニ だけ かわる）');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 20. リズム：おんがくのへやから。さいしょは ちょうせい だけ（まとまりの タブ）
  {
    const { page, errors } = await openPage(browser, 'index.html#/music', MUSIC_ON);
    await page.click('#musicRhythm'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => location.hash) === '#/rhythm' && await page.isVisible('#openingScreen .title-rhythm'), 'おんがくのへやから リズムへ（タイトル）');
    ok((await page.$$('.select-level-buttons .level-pair')).length === 20 && await page.isVisible('#level1') && !(await page.isVisible('#level2')), 'リズムは 20レベル。さいしょは ちょうせい だけ');
    const tabs = await page.$$eval('.level-tabs .level-tab', l => l.map(t => ({ text: t.textContent, locked: t.classList.contains('locked'), on: t.classList.contains('on') })));
    ok(tabs.length === 7 && tabs[0].on && !tabs[0].locked && tabs.slice(1).every(t => t.locked && t.text.startsWith('🔒')), `まとまりの タブ：じゅんび だけ ひらいている（${tabs.map(t => t.text).join('・')}）`);
    await page.click('.level-tab[data-group="beat"]'); await page.waitForTimeout(100);
    ok(await page.isVisible('#level1') && await page.$eval('.level-tab[data-group="prep"]', t => t.classList.contains('on')), 'ひらいていない タブは おせない');
    // しょうせつの つくりかた
    const bad = await page.evaluate(() => {
      const out = [];
      MODES.rhythm.levels.forEach(def => {
        const meter = RHYTHM_METERS[def.meter || '4/4'];
        for (let k = 0; k < 30; k++) {
          const bars = rhythmMakeBars(def);
          if (bars.length !== def.bars) out.push(`${def.label}:数`);
          bars.forEach((bar, b) => {
            const ticks = bar.reduce((s, id) => s + RHYTHM_CELLS[id].ticks, 0);
            if (ticks !== meter.bar) out.push(`${def.label}:${bar.join('')}`);
            if (def.beat && bar.some(id => id !== 'p')) out.push(`${def.label}:★ いがい`);
            if (!def.beat && bar.every(id => RHYTHM_CELLS[id].ev.every(e => e[1] === 'r'))) out.push(`${def.label}:ぜんぶ やすみ`);
            const allowed = [...(def.cells || ['p']), 'r', def.endCell].filter(Boolean);
            if (bar.some(id => !allowed.includes(id))) out.push(`${def.label}:ちがう セル ${bar}`);
            if (def.phrase && b % 2 === 1 && bar[bar.length - 1] !== 'r') out.push(`${def.label}:2しょうせつめの おわりは 休符`);
            if (def.phrase && b % 2 === 0 && bar[bar.length - 1] === 'r') out.push(`${def.label}:1しょうせつめの おわりは 音符`);
          });
          if (def.endRest && bars[bars.length - 1].slice(-1)[0] !== 'r') out.push(`${def.label}:さいごは 休符`);
          if ((def.required || []).some(id => !bars.flat().includes(id))) out.push(`${def.label}:${def.required}が ない`);
        }
      });
      return [...new Set(out)];
    });
    ok(bad.length === 0, `しょうせつは いつも 1しょうせつ ぶん・ぜんぶ やすみ なし・かならず 入れる セルが 入る ${bad.join(' ')}`);
    // タイは 1つに・16ぶと 3れんぷは 長さを 見ない・はやさは 速度の 地図
    const tl = await page.evaluate(() => {
      const tie = rhythmTimeline(MODES.rhythm.levels[11], [['tqe', 'tqq']]);
      const fine = rhythmTimeline(MODES.rhythm.levels[13], [['s4', 'e', 'q', 'r']]);
      const trip = rhythmTimeline(MODES.rhythm.levels[16], [['t3', 'q', 'q', 'r']]);
      const tempoDef = { ...MODES.rhythm.levels[1], bars: 6, tempo: [60, 60, 90, 90, 120, 120] }; // 速度の 地図（しょうせつごとに かわる）
      const speed = rhythmTimeline(tempoDef, rhythmMakeBars(tempoDef));
      const gaps = [0, 4, 8, 12, 16, 20].map(k => +(speed.targets[k + 1].t - speed.targets[k].t).toFixed(3));
      return {
        tie: tie.targets.map(t => `${t.ticks}${t.checkLen ? 'L' : ''}`).join(','),
        fine: fine.targets.map(t => (t.checkLen ? 'L' : '-')).join(''),
        trip: trip.targets.map(t => (t.checkLen ? 'L' : '-')).join(''),
        rest: tie.targets.length, gaps: gaps.join(','),
      };
    });
    ok(tl.tie === '18L,6L,24L', `タイで つないだ 音は 1つ（${tl.tie}）`);
    ok(tl.fine === '----LLL' && tl.trip === '---LL', `16ぶ・3れんぷは 長さを 見ない（${tl.fine} ${tl.trip}）`);
    ok(tl.gaps === '1,1,0.667,0.667,0.5,0.5', `速度の 地図：♩=60 → 90 → 120（${tl.gaps}）`);
    ok(await page.evaluate(() => Math.abs(TamaSound.heardTime() - TamaSound.now()) < 0.5), 'おした 時刻を 音の時計に なおせる');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // テストを はやくするため、テンポを 240 に
  //   はやさを えらべる レベル（tempos）は 3ばいに（はく：240・180・360）
  const fastRhythm = page => page.evaluate(() => MODES.rhythm.levels.forEach(l => { l.bpm = 240; if (l.tempos) l.tempos = l.tempos.map(b => b * 3); }));
  // ぜんぶの レベルを その はやさに（はやさを えらべる レベルは [bpm, bpm+40]。はくの スタンプの レベルは そのまま＝スタンプで つぎが ひらく）
  const setBpm = (page, bpm) => page.evaluate(bpm => MODES.rhythm.levels.forEach(l => { if (l.stampUnlock) return; l.bpm = bpm; if (l.tempos) l.tempos = [bpm, bpm + 40]; }), bpm);
  // いまの レベルの ぜんぶを「ずれ（秒）」で おして、音の おわりの すこし まえで はなした ことに する
  const tapAll = (page, late, skip = () => false) => page.evaluate(([late, skipSrc]) => {
    const run = rhythm.run;
    const skip = new Function('n', 'i', `return (${skipSrc})(n, i);`);
    const offset = run.def.calibrate ? 0 : rhythmOffset();
    run.tl.targets.forEach((tg, i) => {
      if (skip(tg, i)) return;
      rhythmPress(run.start + tg.t + late + offset);
      rhythmRelease(run.start + tg.end - 0.02 + offset);
    });
  }, [late, skip.toString()]);
  const waitDone = page => page.waitForFunction(() => !rhythm.run || rhythm.run.phase === 'done' || rhythm.run.phase === 'ready', null, { timeout: 20000 });
  const rhythmStore = { ...MUSIC_ON, 'tamadoro.rhythm.dataVersion': '4' };

  // 21. リズムの ちょうせい：おす ずれを はかって おぼえる
  {
    const { page, errors } = await openPage(browser, 'index.html#/rhythm', rhythmStore);
    await fastRhythm(page);
    await page.click('#level1'); await page.waitForTimeout(300);
    ok(await page.isVisible('#rhythmScreen') && !(await page.isVisible('#keypadScreen')) && !(await page.isVisible('#rhythmDemo')), 'ちょうせいの 画面（おてほん なし）');
    ok((await page.$$('#rhythmLane .rh-star')).length === 8 && (await page.$$('#rhythmLane .rh-head')).length === 0, 'ちょうせいは ★ 8こ（音符では ない）');
    // 3かい しか おさない → もういちど
    await page.click('#rhythmStart'); await page.waitForTimeout(200);
    await tapAll(page, 0.05, (n, i) => i >= 3);
    await page.waitForFunction(() => rhythm.run.phase === 'ready', null, { timeout: 20000 });
    ok((await page.textContent('#rhythmMessage')).includes('5かい'), 'おした 数が すくないと「5かい いじょう おしてね」');
    // 0.05びょう おそく おす
    await page.click('#rhythmStart'); await page.waitForTimeout(200);
    await tapAll(page, 0.05);
    await waitDone(page); await page.waitForTimeout(300);
    ok(await page.textContent('#modalTitle') === 'ちょうせい できたよ！', 'ちょうせい できた');
    const offset = await page.evaluate(() => rhythmOffset());
    ok(Math.abs(offset - 0.05) < 0.002, `ずれを おぼえる（${offset}）`);
    ok((await page.textContent('#clearTime')).includes('+50'), `ずれを 見せる（${await page.textContent('#clearTime')}）`);
    const d = await page.evaluate(() => JSON.parse(localStorage.getItem('rhythm_coins_1')));
    ok(d.length === 1 && d[0].image === '/img/Lmaru.png', 'ちょうせいの ドロップは そのレベルの色');
    await page.click('#completionModal >> text=もんだいをえらぶ'); await page.waitForTimeout(300);
    ok(await page.isVisible('#level2') && await page.$eval('.level-tab[data-group="beat"]', t => t.classList.contains('on') && !t.classList.contains('locked')),
      '「はく」が ひらいて、① はく の タブに かわる');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  const rhythmAll = { ...rhythmStore, 'tamadoro.rhythm.offset': '0.05' };
  for (let l = 1; l <= 17; l++) rhythmAll[`rhythm_coins_${l}`] = JSON.stringify(Array(3).fill({ image: '/img/Lmaru.png' }));
  rhythmAll['tamadoro.rhythm.stamps'] = JSON.stringify({ v: 4, levels: { 2: [80, 60, 120], 3: [80, 60, 120], 4: [80, 60, 120] } });

  // 22. リズム はく（★）：ぴったり おすと 金・しょうせつごとに ドロップ。ひらいたときは いちばん あたらしい タブ
  {
    const { page, errors } = await openPage(browser, 'index.html#/rhythm', rhythmAll);
    ok(await page.$eval('.level-tab[data-group="more"]', t => t.classList.contains('on')) && await page.isVisible('#level18') && !(await page.isVisible('#level2')),
      'ひらいたときは いちばん あたらしい レベルの タブ（⑤ はってん）');
    await fastRhythm(page);
    await page.click('.level-tab[data-group="beat"]'); await page.waitForTimeout(100);
    ok(await page.isVisible('#level2') && !(await page.isVisible('#level18')), 'タブで まとまりを かえる');
    await page.click('#level2'); await page.waitForTimeout(300);
    ok((await page.$$('#rhythmLane .rh-star')).length === 16 && (await page.$$('#rhythmLane .rh-band')).length === 0, 'はく は ★ 16こ（長さの 帯は ない）');
    // おてほん（おさなくても ミスに ならない）
    await page.click('#rhythmDemo'); await page.waitForTimeout(200);
    ok(await page.evaluate(() => rhythm.run.phase) === 'demo' && !(await page.isVisible('#rhythmStartButtons')), 'おてほん ちゅう');
    await page.waitForFunction(() => rhythm.run.phase === 'ready', null, { timeout: 20000 });
    ok(await page.evaluate(() => problemState.levelMistakes) === 0 && await page.isVisible('#rhythmStart'), 'おてほんの あとは また えらべる（ミス なし）');
    await page.click('#rhythmStart'); await page.waitForTimeout(200);
    // ★は おした しゅんかんだけ：すぐ はなしても いい
    await page.evaluate(() => {
      const run = rhythm.run, off = rhythmOffset();
      run.tl.targets.forEach(tg => { rhythmPress(run.start + tg.t + 0.01 + off); rhythmRelease(run.start + tg.t + 0.03 + off); });
    });
    await waitDone(page); await page.waitForTimeout(300);
    ok(await page.$eval('#completionModal', e => e.style.display) === 'flex' && await page.textContent('#modalTitle') === 'はく、クリア！', 'はく クリア');
    ok((await page.textContent('#clearTime')).replace(/\s+/g, ' ').trim() === 'せいかくさ 100%', `けっかは せいかくさ（${await page.textContent('#clearTime')}）`);
    ok((await page.$$('#rhythmLane .rh-note.perfect')).length === 16, 'ぴったりの ★は 金色に');
    ok(await page.$eval('#rhythmPopup', e => e.textContent === '★' && e.classList.contains('sparkle')), 'ぴったりは キラッと ★');
    ok(!(await page.isVisible('#rhythmSylToggle .on')), '★の レベルには よみがなの きりかえが ない');
    const d = await page.evaluate(() => JSON.parse(localStorage.getItem('rhythm_coins_2')));
    ok(d[d.length - 1].image === '/img/Gmaru.png', 'ミスなしで 金のドロップ');
    ok((await page.$$('.coin')).length >= 4, `しょうせつごとに ドロップが とぶ（${(await page.$$('.coin')).length}）`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 23. リズム タン・ウン（長さ）：はやく はなすと「もう少し！」、休符まで おすと「おしい！」。休符で おすと ミス（入りの ミス 1こ → はいいろ か なし・おなじ もんだい）
  {
    const { page, errors } = await openPage(browser, 'index.html#/rhythm', rhythmAll);
    await setBpm(page, 120);
    await page.click('.level-tab[data-group="quarter"]'); await page.waitForTimeout(100);
    await page.click('#level5'); await page.waitForTimeout(300);
    const bands = await page.evaluate(() => ({ bands: document.querySelectorAll('#rhythmLane .rh-band').length, first: rhythm.run.tl.targets.filter(t => t.bar === 0 && t.checkLen).length, all: rhythm.run.tl.targets.length }));
    ok(bands.bands === bands.first && bands.first > 0 && bands.first < bands.all, `ゲージは はじめの 1しょうせつ だけ（${JSON.stringify(bands)}）`);
    await page.click('#rhythmStart'); await page.waitForTimeout(200);
    const r = await page.evaluate(() => {
      const run = rhythm.run, off = rhythmOffset();
      const tgs = run.tl.targets;
      const at = t => run.start + t + off;
      // 1こめ：0.05びょうで はなす → もう少し！
      const flash = () => document.querySelector('#rhythmLane .rh-playhead').dataset.kind;
      rhythmPress(at(tgs[0].t)); rhythmRelease(at(tgs[0].t + 0.05));
      const short = { len: tgs[0].len, flash: flash(), mark: document.querySelector('#rhythmLane .rh-note[data-n="0"]').classList.contains('short') };
      // 休符の まえの 音符：そこまで ぜんぶ ちゃんと おして、その 音符は おしたまま 休符へ → おしい！
      const k = tgs.findIndex((tg, i) => i > 0 && tg.restAfter);
      for (let i = 1; i < k; i++) { rhythmPress(at(tgs[i].t)); rhythmRelease(at(tgs[i].end - 0.02)); }
      rhythmPress(at(tgs[k].t));
      rhythmCheck(tgs[k].restT + 0.2);
      const late = { len: tgs[k].len, flash: flash(), counts: { ...run.counts }, restLate: document.querySelectorAll('#rhythmLane .rh-restmark.late').length,
        restColor: getComputedStyle(document.querySelector('#rhythmLane .rh-restmark.late .rh-rest, #rhythmLane .rh-restmark.late .rh-rest-fill')).getPropertyValue(document.querySelector('#rhythmLane .rh-restmark.late .rh-rest') ? 'stroke' : 'fill') };
      rhythmRelease(at(tgs[k].restT + 0.25));
      // 休符の まんなかで あたらしく おす → ミス
      const rest = run.tl.rests.find(x => x.t > tgs[k].t);
      rhythmPress(at((rest.t + rest.end) / 2)); rhythmRelease(at((rest.t + rest.end) / 2 + 0.05));
      const restMiss = { flash: flash(), red: document.querySelectorAll('#rhythmLane .rh-restmark.miss').length, mistakes: problemState.levelMistakes };
      // のこりは ちゃんと
      tgs.forEach((tg, i) => { if (i > k) { rhythmPress(at(tg.t)); rhythmRelease(at(tg.end - 0.02)); } });
      return { short, late, restMiss, okLen: tgs.every((tg, i) => i === 0 || i === k || tg.len === 'ok') };
    });
    ok(r.short.len === 'short' && r.short.flash === 'short' && r.short.mark, `はやく はなすと「もう少し！」（オレンジ。${JSON.stringify(r.short)}）`);
    ok(r.okLen, 'おわりの すこし まえまで おせば 長さ OK');
    ok(r.late.len === 'late' && r.late.flash === 'late' && r.late.counts.late === 1, `休符まで おしつづけると「おしい！」（${JSON.stringify(r.late)}）`);
    ok(r.late.restLate === 1 && r.late.restColor === 'rgb(230, 126, 34)', `休符を 休めなかった：その 休符が オレンジ（${r.late.restLate}・${r.late.restColor}）`);
    ok(r.restMiss.flash === 'miss' && r.restMiss.red === 1 && r.restMiss.mistakes === 1, `休符で あたらしく おすと ミス（休符が 赤。${JSON.stringify(r.restMiss)}）`);
    ok(await page.textContent('#rhythmPopup') !== 'もう少し！', 'はんていの 文字は 出さない');
    await waitDone(page); await page.waitForTimeout(300);
    ok(await page.$eval('#completionModal', e => e.style.display) === 'flex' && await page.textContent('#modalTitle') === 'もういちど ちょうせん！', '入りの ミスが あると もういちど');
    const acc23 = await page.evaluate(() => rhythm.run.accuracy);
    ok(acc23 > 0 && acc23 < 100 && /せいかくさ \d+%/.test((await page.textContent('#clearTime')).replace(/\s+/g, ' ')), `けっかは せいかくさ（${acc23}%）`);
    ok(/休符で おした/.test(await page.textContent('#bestTime')), `ことば（${await page.textContent('#bestTime')}）`);
    const d = await page.evaluate(() => JSON.parse(localStorage.getItem('rhythm_coins_5')));
    const out23 = await page.evaluate(() => rhythm.run.outcome);
    ok(out23 === 'none' && acc23 <= 50 && d.length === 3, `休符で おすと 音符より おおく おした ことに なり ドロップ なし・せいかくさ 50% まで（${out23}・${acc23}%・${d.length}）`);
    ok(await page.textContent('#completionModal button[onclick="retryLevel()"]') === 'もういちど おなじ もんだい', 'ボタンは「もういちど おなじ もんだい」');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 24. リズム：おさない・休符で おす と ミス → ミスが おおいと ドロップなし・おなじ もんだい
  {
    const { page, errors } = await openPage(browser, 'index.html#/rhythm', rhythmAll);
    await setBpm(page, 120);
    await page.click('.level-tab[data-group="eighth"]'); await page.waitForTimeout(100);
    await page.click('#level8'); await page.waitForTimeout(300);
    await page.click('#rhythmStart'); await page.waitForTimeout(200);
    // 「いいね」の はんいを 1こ ためす
    const good = await page.evaluate(() => {
      const run = rhythm.run, tg = run.tl.targets[0];
      rhythmPress(run.start + tg.t + rhythmOffset() + 0.12);
      rhythmRelease(run.start + tg.end + rhythmOffset());
      return tg.result;
    });
    ok(good === 'good', `0.12びょう おそいと「いいね」（${good}）`);
    // 休符の はじめで おしても ミス。おなじ 休符で 2かい おしても 1こ
    const restStart = await page.evaluate(() => {
      const run = rhythm.run, r = run.tl.rests.find(x => x.t > run.tl.targets[0].end), t = run.start + r.t + 0.01 + rhythmOffset();
      rhythmPress(t); rhythmRelease(t + 0.02); rhythmPress(t + 0.04); rhythmRelease(t + 0.05);
      return problemState.levelMistakes;
    });
    ok(restStart === 1, `休符の はじめで おしても ミス（1つの 休符で 1こ。${restStart}）`);
    // 休符で おす・ほかは おさない
    await page.evaluate(() => {
      const run = rhythm.run;
      run.tl.rests.forEach(r => { const t = run.start + (r.t + r.end) / 2 + rhythmOffset(); rhythmPress(t); rhythmRelease(t + 0.02); });
    });
    await waitDone(page); await page.waitForTimeout(300);
    ok(await page.$eval('#mistakeModal', e => e.style.display) !== 'flex' && await page.$eval('#completionModal', e => e.style.display) === 'flex'
      && await page.textContent('#modalTitle') === 'もういちど ちょうせん！', 'ミスが おおくても「ざんねん」では なく もういちど');
    ok(/休符で おした|音符より (おおく|すくなく) おした|ずれた 入りが おおかった/.test(await page.textContent('#bestTime')), `ことば（${await page.textContent('#bestTime')}）`);
    ok((await page.evaluate(() => JSON.parse(localStorage.getItem('rhythm_coins_8')))).length === 3, 'ドロップなし');
    ok((await page.$$('#rhythmLane .rh-note.miss')).length > 0, 'おさなかった 音符は 赤');
    const bars = await page.evaluate(() => JSON.stringify(rhythm.run.bars));
    await page.click('#completionModal button[onclick="retryLevel()"]'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => JSON.stringify(rhythm.run.bars)) === bars, 'もういちど おなじ もんだい');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 25. リズム：画面を おすと 音・おしている あいだ たいこが へこむ（ボタンでは おしたことに ならない）・もどると とまる
  {
    const { page, errors } = await openPage(browser, 'index.html#/rhythm', rhythmAll);
    await fastRhythm(page);
    await page.click('.level-tab[data-group="quarter"]'); await page.waitForTimeout(100);
    await page.click('#level5'); await page.waitForTimeout(300);
    await page.evaluate(() => {
      window.__downs = 0; window.__ups = 0;
      const p = rhythmPress, r = rhythmRelease;
      window.rhythmPress = (...a) => { window.__downs++; return p(...a); };
      window.rhythmRelease = (...a) => { window.__ups++; return r(...a); };
    });
    await page.mouse.move(200, 600); await page.mouse.down(); await page.waitForTimeout(50);
    ok(await page.$eval('#rhythmPad', e => e.classList.contains('hit') && e.classList.contains('down')), 'おしている あいだ たいこが へこむ');
    await page.mouse.up(); await page.waitForTimeout(50);
    ok(await page.$eval('#rhythmPad', e => !e.classList.contains('down')), 'はなすと もどる');
    ok(await page.evaluate(() => window.__downs === 1 && window.__ups === 1 && rhythm.run.phase === 'ready' && rhythm.run.tl.targets.every(t => !t.result)), 'スタート まえは はんていしない');
    await page.click('#rhythmStart'); await page.waitForTimeout(150);
    ok(await page.evaluate(() => window.__downs) === 1, 'ボタンを おしても おしたことに ならない');
    await page.mouse.move(900, 650); await page.mouse.down(); await page.mouse.up();
    await page.keyboard.down('Space'); await page.keyboard.up('Space'); await page.waitForTimeout(100);
    ok(await page.evaluate(() => window.__downs === 3 && window.__ups === 3), '画面の どこでも・スペースキーでも おせる（おす・はなす）');
    await page.click('#rhythmScreen .returnButton'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => rhythm.run === null) && await page.isVisible('#openingScreen'), 'もどると リズムは とまる');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 26. リズムの 見た目：よみがなの きりかえ・タイの うしろは 書かない・ゲージ・拍子の 区切り・メトロノーム
  {
    const { page, errors } = await openPage(browser, 'index.html#/rhythm', rhythmAll);
    await page.click('.level-tab[data-group="more"]'); await page.waitForTimeout(100);
    await page.click('#level12'); await page.waitForTimeout(300);
    const kana = () => page.evaluate(() => [...document.querySelectorAll('#rhythmLane .rh-kana')].filter(t => getComputedStyle(t).display !== 'none').map(t => t.textContent).length);
    const all = await page.evaluate(() => document.querySelectorAll('#rhythmLane .rh-kana').length);
    const first = await page.evaluate(() => document.querySelectorAll('#rhythmLane .rh-kana:not(.rh-later)').length);
    const bar0 = await page.evaluate(() => rhythm.run.tl.events.filter((ev, i) => ev.bar === 0 && ev.kind !== 's' && !(i > 0 && rhythm.run.tl.events[i - 1].tie)).reduce((n, ev) => n + ev.syl.split('|').length, 0));
    ok(await page.$eval('#rhythmSylToggle [data-syl="none"]', b => b.classList.contains('on')) && await kana() === 0, 'よみがなは さいしょは なし');
    await page.click('#rhythmSylToggle [data-syl="first"]'); await page.waitForTimeout(50);
    ok(await kana() === first && first === bar0 && first < all, `はじめ：はじめの 1しょうせつ だけ（${first}/${all}）`);
    await page.click('#rhythmSylToggle [data-syl="all"]'); await page.waitForTimeout(50);
    ok(await kana() === all, 'ぜんぶ');
    await page.click('#rhythmSylToggle [data-syl="first"]'); await page.waitForTimeout(50);
    ok(await page.evaluate(() => rhythm.run.tl.targets.every(t => !t.result) && document.activeElement.tagName !== 'BUTTON'), 'きりかえを おしても「おす」に ならない');
    await page.click('#rhythmScreen .returnButton'); await page.waitForTimeout(200);
    await page.click('#level13'); await page.waitForTimeout(300);
    ok(await kana() > 0 && await page.$eval('#rhythmSylToggle [data-syl="first"]', b => b.classList.contains('on')) && await page.evaluate(() => localStorage.getItem('tamadoro.rhythm.syllables')) === '"first"', 'つぎの レベルでも はじめ のまま（おぼえておく）');
    await page.click('#rhythmSylToggle [data-syl="none"]'); await page.waitForTimeout(50);
    ok(await kana() === 0, 'なし');
    ok(await page.evaluate(() => { localStorage.setItem('tamadoro.rhythm.syllables', '"first2"'); return rhythmSyllableMode(); }) === 'first', 'まえの 版の「はじめの 2しょうせつ」は「はじめ」に');
    const v = await page.evaluate(() => {
      const L = MODES.rhythm.levels;
      const words = (def, bars) => (rhythmScoreSVG(def, rhythmTimeline(def, bars), 9).match(/rh-kana[^>]*>[^<]*/g) || []).map(t => t.split('>')[1]).join(',');
      const kinds = def => [...new Set(rhythmTimeline(def, rhythmMakeBars(def)).clicks.map(c => c.kind))].sort().join(',');
      const countBars = def => rhythmTimeline(def, rhythmMakeBars(def)).countBars;
      return {
        tie: words(L[11], [['tqe', 'tqq']]), dot: words(L[12], [['dq', 'q', 'r']]),
        gauge: [0.3, 0.5, 0.6, 0.75, 0.9].map(p => +rhythmGauge({ ticks: 12 }, p).toFixed(3)).join(',') + '/' + rhythmGauge({ ticks: 24 }, 0.5),
        passLine: document.querySelectorAll('#rhythmLane .rh-pass').length,
        k68: rhythmTimeline(L[17], rhythmMakeBars(L[17])).clicks.slice(0, 7).map(c => c.kind).join(','),
        k16: kinds(L[13]), kBeat: kinds(L[1]), k24: kinds(L[9]),
        c24: countBars(L[9]), c34: countBars(L[10]), c44: countBars(L[4]), c68: countBars(L[17]),
        beam16: (() => { const svg = rhythmScoreSVG(L[15], rhythmTimeline(L[15], [['s2rs', 's2rs', 's2rs', 's2rs']]), 9); return `${(svg.match(/rh-beam/g) || []).length}/${(svg.match(/rh-flag/g) || []).length}`; })(),
        beamOff: (() => { const svg = rhythmScoreSVG(L[15], rhythmTimeline(L[15], [['rs3', 'rs3', 'rs3', 'rs3']]), 9); return `${(svg.match(/rh-beam/g) || []).length}/${(svg.match(/rh-flag/g) || []).length}`; })(),
      };
    });
    ok(v.tie === 'ター,タ,ター', `タイの うしろの 音は よみがなを 書かない（${v.tie}）`);
    ok(v.dot === 'ター,タ,タン,ウン', `ふてんの ぶんは よみがなを 書かない（${v.dot}）`);
    ok(v.gauge === '0.45,0.75,0.85,1,1/0.75', `ゲージ：はんぶん おすと 75%、75% おすと いっぱい（${v.gauge}）`);
    ok(v.passLine === 0, 'ゲージに 目安の せんは ない');
    ok(v.k68 === 'strong,sub,sub,beat,sub,sub,strong', `6/8 の ピッは タ・ト・ト・ティ・ト・ト（${v.k68}）`);
    ok(v.k16 === 'beat,first,sub' && v.kBeat === 'beat,first' && v.k24 === 'beat,strong', `1拍めは ピ・ほかは ト・16ぶは うらの テ も・ひょうしは 1拍めが つよい（${v.k16} / ${v.kBeat} / ${v.k24}）`);
    ok(v.beam16 === '12/0', `タ カ ウ カ：まんなかの 16ぶきゅうふを こえて 連こうで つなぐ（1拍に 3本・はた なし。${v.beam16}）`);
    ok(v.beamOff === '12/0', `ウ カ タ カ（はじめが 休符）は うしろの 3つを つなぐ（${v.beamOff}）`);
    ok(v.c44 === 2 && v.c34 === 2 && v.c68 === 2 && v.c24 === 4, `はじめの カウントは 2しょうせつ（2/4 は 4しょうせつ。4/4 ${v.c44}・3/4 ${v.c34}・6/8 ${v.c68}・2/4 ${v.c24}）`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 27. はやさの スタンプ：はくは ♩=80 → 60・120。ぜんぶ そろうと ひとこと・つぎが ひらく・そのあとは ランダム
  {
    const { page, errors } = await openPage(browser, 'index.html#/rhythm', { ...rhythmStore, 'tamadoro.rhythm.offset': '0', rhythm_coins_1: JSON.stringify([{ image: '/img/Lmaru.png' }]) });
    await fastRhythm(page); // はく：240・180・360
    await page.click('.level-tab[data-group="beat"]'); await page.waitForTimeout(100);
    ok(await page.isVisible('#level2') && !(await page.isVisible('#level3')) && await page.$$eval('#lock2 .level-stamp', l => l.length === 3 && l.every(x => !x.classList.contains('on'))), 'レベル選びに はやさの スタンプ（まだ ない）');
    await page.click('#level2'); await page.waitForTimeout(300);
    const chips = () => page.$$eval('#rhythmTempos .rhythm-tempo', l => l.map(b => `${b.dataset.bpm}${b.classList.contains('on') ? '*' : ''}${b.disabled ? 'x' : ''}${(b.querySelector('.rhythm-stamp') || { textContent: '' }).textContent}`).join(' '));
    ok(await chips() === '240* 180x 360x', `さいしょは ♩=80（3ばい）だけ（${await chips()}）`);
    const play = async () => {
      await page.click('#rhythmStart'); await page.waitForTimeout(100);
      await tapAll(page, 0.01);
      await waitDone(page); await page.waitForTimeout(300);
      const text = await page.textContent('#bestTime');
      await page.click('#completionModal >> text=もんだいをえらぶ'); await page.waitForTimeout(300);
      return text;
    };
    const first = await play();
    ok(first.includes('スタンプ') && first.includes('ちょうせん'), `きほんを クリアすると スタンプ・ほかの はやさが ひらく（${first}）`);
    ok(!(await page.isVisible('#level3')), 'スタンプ 1こでは つぎは ひらかない');
    await page.click('#level2'); await page.waitForTimeout(300);
    ok(await chips() === '240✓ 180* 360', `つぎは まだの はやさ（${await chips()}）`);
    await play();
    await page.click('#level2'); await page.waitForTimeout(300);
    await page.click('#rhythmTempos [data-bpm="360"]'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => rhythm.run.bpm) === 360 && (await page.textContent('#rhythmInfo')).startsWith('♩=360'), 'はやさを えらぶ');
    const last = await play();
    ok(last.includes('おなじ 間かく') && last.includes('つぎの レベルが ひらいたよ'), `ぜんぶ そろうと ひとことと 解放（${last}）`);
    ok(await page.isVisible('#level3') && await page.$$eval('#lock2 .level-stamp.on', l => l.length === 3), 'つぎの レベルが ひらく・スタンプ 3こ');
    const bpms = new Set();
    for (let k = 0; k < 12; k++) {
      await page.click('#level2'); await page.waitForTimeout(150);
      bpms.add(await page.evaluate(() => rhythm.run.bpm));
      await page.click('#rhythmScreen .returnButton'); await page.waitForTimeout(150);
    }
    ok(bpms.size >= 2, `そのあとは さいしょ おまかせ（ランダム。${[...bpms].join(',')}）`);
    await page.click('#level2'); await page.waitForTimeout(300);
    const coins0 = await page.$$eval('.reward-coin', l => l.length);
    ok(await chips() === 'random* 240✓ 180✓ 360✓', `おまかせ と、じぶんで えらぶ はやさ（${await chips()}）`);
    await page.click('#rhythmTempos [data-bpm="180"]'); await page.waitForTimeout(200);
    await page.click('#rhythmTempos [data-bpm="360"]'); await page.waitForTimeout(200);
    ok(await page.evaluate(() => rhythm.run.bpm) === 360 && await chips() === 'random 240✓ 180✓ 360*✓', `じぶんで えらべる（${await chips()}）`);
    ok(await page.$$eval('.reward-coin', l => l.length) === coins0, `はやさを かえても 右上の ドロップは ふえない（${coins0}）`);
    // 4ぶおんぷは「ふつう」「はやい」。つぎは ドロップ 3こで ひらく（スタンプでは ない）
    await page.evaluate(() => { localStorage.setItem('rhythm_coins_4', JSON.stringify([1, 2, 3].map(() => ({ image: '/img/Mmaru.png' })))); });
    await page.click('#rhythmScreen .returnButton'); await page.waitForTimeout(200);
    await page.evaluate(() => { TamaStore.writeJSON('tamadoro.rhythm.stamps', { v: 4, levels: { ...rhythmStampData().levels, 3: [240, 180, 360], 4: [240, 180, 360] } }); returnMenu(); });
    await page.click('.level-tab[data-group="quarter"]'); await page.waitForTimeout(100);
    await page.click('#level5'); await page.waitForTimeout(300);
    ok((await page.textContent('#rhythmTempos')).includes('ふつう') && await chips() === '240* 336x', `4ぶおんぷは ふつう・はやい（${await chips()}）`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 28. けっか：ドロップは せいかくさで きめる。入りの ずれ なし・90% いじょう → 金、80% いじょう → そのレベルの 色（つぎの もんだい・スタンプ）
  //     入りの ずれ 1こ まで・70% いじょう → はいいろ（おなじ もんだい）、それ いがい → なし（おなじ もんだい）
  //     おしすぎ・おしたりない・入りの ずれ 4こ いじょう → なし・せいかくさ 50% まで
  {
    const { page, errors } = await openPage(browser, 'index.html#/rhythm', rhythmAll);
    await setBpm(page, 200);
    await page.click('.level-tab[data-group="quarter"]'); await page.waitForTimeout(100);
    await page.click('#level5'); await page.waitForTimeout(300);
    // hold：音符の 長さの どれだけ おすか。extra：count（カウントで おす）・double（1つめで 2かい おす）・skip（1つめを おさない）
    //   late1・late4（はじめの 1こ・4こを 0.13びょう おくれて おす ＝「いいね」）
    const play = async (hold, extra = '') => {
      const before = await page.evaluate(() => JSON.stringify(rhythm.run.bars));
      await page.click('#rhythmStart'); await page.waitForTimeout(100);
      await page.evaluate(([hold, extra]) => {
        const run = rhythm.run, off = rhythmOffset();
        // カウントの ところで おす（かぞえない）
        if (extra === 'count') { rhythmPress(run.start + 0.05 + off); rhythmRelease(run.start + 0.1 + off); }
        // おくらせる 音符：つぎの 音符まで 0.3びょう いじょう ある もの（つぎの 音符と まちがえない）
        const ts = run.tl.targets, lateN = { late1: 1, late4: 4 }[extra] || 0;
        const lateSet = new Set(ts.map((tg, i) => i).filter(i => !ts[i + 1] || ts[i + 1].t - ts[i].t >= 0.3).slice(0, lateN));
        run.tl.targets.forEach((tg, i) => {
          if (extra === 'skip' && i === 0) return;
          // 1つの 音符で 2かい おす（おしすぎ）
          if (extra === 'double' && i === 0) { rhythmPress(run.start + tg.t + off); rhythmRelease(run.start + tg.t + 0.01 + off); rhythmPress(run.start + tg.t + 0.02 + off); }
          else rhythmPress(run.start + tg.t + off + (lateSet.has(i) ? 0.13 : 0));
          rhythmRelease(run.start + tg.t + (tg.end - tg.t) * hold + off);
        });
      }, [hold, extra]);
      await waitDone(page); await page.waitForTimeout(300);
      const out = { title: await page.textContent('#modalTitle'), text: await page.textContent('#bestTime'), outcome: await page.evaluate(() => rhythm.run.outcome),
        button: await page.textContent('#completionModal button[onclick="retryLevel()"]'),
        stamps: await page.evaluate(() => rhythmStamps(5).join(',')),
        acc: await page.evaluate(() => rhythm.run.accuracy), accText: (await page.textContent('#clearTime')).replace(/\s+/g, ' ').trim(),
        drops: await page.evaluate(() => JSON.parse(localStorage.getItem('rhythm_coins_5')).map(d => d.image)),
        // おなじ もんだいを もういちど か（rhythm.next。あたらしい もんだいが たまたま おなじ ならびに なる ことも ある ので、がくふでは くらべない）
        next: await page.evaluate(() => !!rhythm.next) };
      await page.click('#completionModal button[onclick="retryLevel()"]'); await page.waitForTimeout(300);
      out.same = out.next && await page.evaluate(() => JSON.stringify(rhythm.run.bars)) === before;
      out.drop = out.drops[out.drops.length - 1]; out.n = out.drops.length; delete out.drops;
      return out;
    };
    const short = await play(0.3);
    ok(short.outcome === 'none' && short.acc < 70 && short.n === 3 && short.title === 'もういちど ちょうせん！' && short.button === 'もういちど おなじ もんだい' && short.same && short.stamps === '',
      `入りが ぴったりでも 長さが みじかすぎると 70% に とどかず なし・おなじ もんだい（${JSON.stringify(short)}）`);
    const normal = await play(0.4);
    ok(normal.outcome === 'normal' && normal.acc >= 80 && normal.acc < 90 && normal.drop === '/img/Bmaru.png' && normal.n === 4 && normal.button === 'つぎの もんだい' && normal.stamps === '200' && !normal.same && normal.text.includes('90%'),
      `入りの ミス なし・80% いじょうで ふつうの色・スタンプ・つぎの もんだい（${JSON.stringify(normal)}）`);
    const gray = await play(0.8, 'late1');
    ok(gray.outcome === 'gray' && gray.acc >= 70 && gray.drop === '/img/Nmaru.png' && gray.n === 5 && gray.title === 'もういちど ちょうせん！' && gray.same && gray.stamps === '200',
      `入りの ずれ 1こ・70% いじょうで はいいろ・おなじ もんだい・スタンプなし（${JSON.stringify(gray)}）`);
    const half = await play(0.6, 'count');
    ok(half.outcome === 'gold' && half.drop === '/img/Gmaru.png' && half.n === 6 && half.stamps === '200,240', `入りの ミス なし・90% いじょうで 金（ゲージ 75% いじょうで 長さ まんてん）・カウントで おしたのは かぞえない（${JSON.stringify(half)}）`);
    ok(half.acc === 100 && half.accText === 'せいかくさ 100%', `けっかは せいかくさ：ぜんぶ ぴったり・ゲージ 75% いじょうなら 100%（${half.accText}）`);
    // ドロップ なし（せいかくさは 50% まで）：おしすぎ・おしたりない・入りの ずれ 4こ いじょう
    const many = await play(0.8, 'double');
    ok(many.acc <= 50 && many.outcome === 'none' && many.n === 6 && many.same && /音符より おおく おした/.test(many.text), `おしすぎは ドロップ なし・50% まで（${JSON.stringify(many)}）`);
    const few = await play(0.8, 'skip');
    ok(few.acc <= 50 && few.outcome === 'none' && few.n === 6 && few.same && /音符より すくなく おした/.test(few.text), `おしたりないと ドロップ なし・50% まで（${JSON.stringify(few)}）`);
    const zure4 = await play(0.8, 'late4');
    ok(zure4.acc <= 50 && zure4.outcome === 'none' && zure4.n === 6 && /ずれた 入りが おおかった/.test(zure4.text), `入りの ずれ 4こで ドロップ なし・50% まで（${JSON.stringify(zure4)}）`);
    // せいかくさの けいさん：音符は 入り はんぶん＋長さ はんぶん（長さは はんぶん まで おせば まんてん、みじかいと 2じょうで へる）。休符の ミスは わる 数が ふえる
    const acc = await page.evaluate(() => {
      const tg = (result, held, checkLen = true) => ({ result, checkLen, gauge: rhythmGauge({}, held) });
      const run = (targets, rests = [], presses = targets.length) => rhythmAccuracy({ tl: { targets, rests }, counts: { presses } });
      const all = held => run(Array.from({ length: 8 }, () => tg('perfect', held)));
      return {
        full: all(0.9), half: all(0.5), p30: all(0.3), p10: all(0.1),
        good: run([tg('good', 0.9), tg('perfect', 0.9)]), star: run([tg('perfect', 0, false), tg('miss', 0, false)]),
        rest: run([tg('perfect', 0.9), tg('perfect', 0.9)], [{ missed: true }, {}]), extra: run([tg('perfect', 0.9)], [], 2),
        few: run(Array.from({ length: 8 }, () => tg('perfect', 0.9)), [], 7),
        zure3: run([...Array.from({ length: 3 }, () => tg('good', 0.9)), ...Array.from({ length: 5 }, () => tg('perfect', 0.9))]),
        zure4: run([...Array.from({ length: 4 }, () => tg('good', 0.9)), ...Array.from({ length: 4 }, () => tg('perfect', 0.9))]),
      };
    });
    ok(acc.full === 100 && acc.half === 100 && acc.p30 === 68 && acc.p10 === 52, `入りが ぴったりでも 長さが みじかいと ひくく（はんぶん 100・3わり ${acc.p30}・1わり ${acc.p10}）`);
    ok(acc.good === 87 && acc.star === 50 && acc.rest === 66 && acc.extra === 50, `いいね・★・休符の ミス・おしすぎ（${JSON.stringify(acc)}）`);
    ok(acc.few === 50 && acc.zure3 === 90 && acc.zure4 === 50, `おしたりない・入りの ずれ 4こ いじょうは 50% まで（${JSON.stringify(acc)}）`);
    // ドロップの きめかた（入りの ずれの 数・せいかくさ・ドロップ なしの じょうけん）
    const grades = await page.evaluate(() => [[0, 95], [0, 90], [0, 89], [0, 80], [0, 79], [1, 95], [1, 70], [1, 69], [2, 99], [3, 99], [0, 100, true]]
      .map(([z, a, failed]) => rhythmGradeOf(z, a, failed)).join(','));
    ok(grades === 'gold,gold,normal,normal,gray,gray,gray,none,none,none,none', `ドロップの きめかた（${grades}）`);
    ok(await page.$eval('#completionModal .drill-only', e => getComputedStyle(e).display) === 'none', 'リズムの けっかには「おめでとう！」を 出さない');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 29. 4しょうせつの かたち：はじまり（拍の 頭から）・つなぎ（ひと息）・もりあがり（1の まえ はんぶん＋こまかく）・おわり（2の まえ はんぶん＋タン／ウタ／タカタン＋休符）
  {
    const { page, errors } = await openPage(browser, 'index.html#/rhythm', rhythmAll);
    const r = await page.evaluate(() => {
      const out = {};
      [5, 7, 8, 9, 12, 14, 17, 18].forEach(level => {
        const def = MODES.rhythm.levels[level - 1], meter = rhythmMeter(def);
        const st = { busier: 0, bad: [], offS: 0, end: {} };
        const breath = RHYTHM_BREATH.filter(id => def.cells.includes(id));
        for (let k = 0; k < 120; k++) {
          const offbeat = k >= 60;
          const [b1, b2, b3, b4] = rhythmMakeBars(def, null, offbeat);
          const starts = b => RHYTHM_CELLS[b[0]].ev[0][1] !== 'r';
          if ([b1, b2, b3, b4].some(b => rhythmTicks(b) !== meter.bar)) st.bad.push('ながさ');
          if (!def.required.every(id => [b1, b2, b3, b4].flat().includes(id))) st.bad.push('required');
          if (!starts(b1)) { if (offbeat) st.offS++; else st.bad.push('1が 裏から'); }
          if (!(breath.length ? breath : ['q']).includes(b2[b2.length - 1])) st.bad.push('2の ひと息 ' + b2.join(' '));
          if (!b3.join().startsWith(rhythmHead(b1, meter).join())) st.bad.push('3の まえ はんぶん');
          if (b3.slice(rhythmHead(b1, meter).length).some(id => RHYTHM_CELLS[id].ev.some(e => e[1] === 'r'))) st.bad.push('3に 休符');
          if (rhythmOnsets(b3) > rhythmOnsets(b1)) st.busier++;
          const last = b4[b4.length - 1], before = b4[b4.length - 2];
          if (def.endRest && (last !== 'r' || !['q', 're', 'se'].includes(before))) st.bad.push('4の おわり ' + b4.join(' '));
          if (def.endRest) st.end[before] = (st.end[before] || 0) + 1;
          if (def.endCell && last !== def.endCell) st.bad.push('4の おわり');
          if (b2.join() === b4.join()) st.bad.push('2と 4が おなじ');
        }
        st.bad = [...new Set(st.bad)];
        out[level] = st;
      });
      return out;
    });
    ok(Object.values(r).every(st => st.bad.length === 0), `4しょうせつの かたち（${JSON.stringify(Object.entries(r).filter(([, st]) => st.bad.length).map(([l, st]) => l + ':' + st.bad.join('/')))}）`);
    ok(Object.entries(r).every(([l, st]) => st.busier >= (l === '5' ? 50 : 80)), `3しょうせつめは 1しょうせつめより 音が おおい（${Object.entries(r).map(([l, st]) => l + ':' + st.busier).join(' ')}）`);
    ok(r[8].offS > 0, `ドロップを とった あとは 裏から はじまる ことも（8：${r[8].offS}）`);
    ok(r[8].end.q > r[8].end.re * 2 && r[8].end.re > 0 && r[14].end.q > r[14].end.se * 2 && r[14].end.se > 0 && Object.keys(r[5].end).join() === 'q',
      `4しょうせつめの 3拍めは タン（おおく）・ウタ・タカタン（8：${JSON.stringify(r[8].end)}、14：${JSON.stringify(r[14].end)}、5：${JSON.stringify(r[5].end)}）`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 29-4. 楽器（段4）：レベル選びの したに「がっき」（いつもの 音＋3つ）。ひらいた まとまりの 楽器から 引く・タブで 引きなおす・
  //       えらんだ 楽器は のこる。おした 音・おてほんが その 楽器に。2分音符 いじょうで トレモロ（する 楽器だけ）。ちょうせいは いつもの 音
  {
    // まだ はくも ひらいて いない：楽器は 出さない
    {
      const { page, errors } = await openPage(browser, 'index.html#/rhythm', { ...rhythmStore });
      ok(!(await page.$('#rhythmInstruments')), 'はじめ（ちょうせい だけ）は 楽器を 出さない');
      ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
      await page.close();
    }
    // はく だけ ひらいた：はくの 楽器から 3つ
    {
      const { page, errors } = await openPage(browser, 'index.html#/rhythm', { ...rhythmStore, rhythm_coins_1: JSON.stringify([{ image: '/img/Lmaru.png' }]) });
      const r = await page.evaluate(() => ({ pool: rhythmInstrumentPool().join(','), shown: [...document.querySelectorAll('#rhythmInstruments .rh-inst')].map(b => b.dataset.inst) }));
      ok(r.pool === 'claves,maracas,snare,cymbal' && r.shown.length === 4 && r.shown[0] === '' && r.shown.slice(1).every(id => r.pool.split(',').includes(id)),
        `はく だけ ひらくと はくの 楽器から 3つ（${JSON.stringify(r)}）`);
      ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
      await page.close();
    }
    const { page, errors } = await openPage(browser, 'index.html#/rhythm', rhythmAll);
    const pick = () => page.evaluate(() => [...document.querySelectorAll('#rhythmInstruments .rh-inst')].map(b => (b.classList.contains('on') ? '*' : '') + b.dataset.inst));
    const first = await pick();
    const icons = await page.evaluate(() => [...document.querySelectorAll('#rhythmInstruments .rh-inst img')].every(img => img.complete && img.naturalWidth > 0));
    ok(first.length === 4 && first[0] === '*' && icons, `いつもの 音（えらんで ある）＋ 楽器 3つ・絵が 出る（${first.join(',')}）`);
    const all = await page.evaluate(() => rhythmInstrumentPool().length);
    ok(all === 19 && await page.evaluate(() => Object.values(MODES.rhythm.instruments).flat().every(id => TamaSound.INSTRUMENTS[id])), `ぜんぶ ひらくと 19この 楽器（${all}）`);
    // タブを かえると 引きなおす
    const seen = new Set();
    for (const g of ['beat', 'quarter', 'eighth', 'meter', 'more', 'beat', 'quarter', 'eighth', 'meter', 'more']) {
      await page.click(`.level-tab[data-group="${g}"]`); await page.waitForTimeout(30);
      (await pick()).slice(1).forEach(id => seen.add(id));
    }
    ok(seen.size > 3, `タブを かえるたびに 引きなおす（${seen.size}しゅるい 出た）`);
    // えらぶと ためしに 鳴る・えらんだ 楽器は 引きなおしても のこる
    await page.evaluate(() => { window.instNotes = []; const f = TamaSound.instrumentNote.bind(TamaSound); TamaSound.instrumentNote = (id, when, sec, o = {}) => { window.instNotes.push({ id, sec, roll: !!o.roll }); return f(id, when, sec, o); }; });
    const chosen = (await pick())[2];
    await page.click(`#rhythmInstruments .rh-inst[data-inst="${chosen}"]`); await page.waitForTimeout(50);
    ok(await page.evaluate(() => rhythm.instrument) === chosen && await page.evaluate(() => window.instNotes.length === 1 && window.instNotes[0].id === rhythm.instrument), `えらぶと その 楽器が ためしに 鳴る（${chosen}）`);
    let kept = true;
    for (const g of ['beat', 'more', 'eighth', 'quarter', 'meter']) {
      await page.click(`.level-tab[data-group="${g}"]`); await page.waitForTimeout(30);
      const now = await pick();
      if (!now.includes('*' + chosen) || now.filter(x => x.startsWith('*')).length !== 1) kept = false;
    }
    ok(kept, 'えらんだ 楽器は タブを かえても のこる');
    // ターアー（2分音符）を スネアで：2分音符は トレモロ、4分音符は 1かい
    await page.evaluate(() => rhythmPickInstrument('snare'));
    await setBpm(page, 120);
    await page.click('.level-tab[data-group="quarter"]'); await page.waitForTimeout(50);
    await page.click('#level6'); await page.waitForTimeout(300);
    await page.evaluate(() => { window.instNotes = []; });
    await page.click('#rhythmDemo'); await page.waitForTimeout(100);
    const demo = await page.evaluate(() => {
      const tgs = rhythm.run.tl.targets;
      return { n: window.instNotes.length, targets: tgs.length, snare: window.instNotes.every(x => x.id === 'snare'),
        roll: window.instNotes.map(x => x.roll).join() === tgs.map(tg => tg.ticks >= 24).join(), anyRoll: tgs.some(tg => tg.ticks >= 24) };
    });
    ok(demo.n === demo.targets && demo.snare && demo.roll && demo.anyRoll, `おてほんも その 楽器・2分音符は トレモロ（${JSON.stringify(demo)}）`);
    await waitDone(page); await page.waitForTimeout(200);
    await page.click('#rhythmStart'); await page.waitForTimeout(100);
    const play = await page.evaluate(() => {
      const starts = [];
      const f = TamaSound.instrumentStart.bind(TamaSound);
      TamaSound.instrumentStart = (id, o = {}) => { starts.push({ id, roll: !!o.roll }); return f(id, o); };
      const run = rhythm.run, off = rhythmOffset(), tgs = run.tl.targets;
      const half = tgs.find(tg => tg.ticks >= 24), quarter = tgs.find(tg => tg.ticks === 12);
      const press = tg => { rhythmPress(run.start + tg.t + off); rhythmRelease(run.start + tg.t + 0.1 + off); };
      if (quarter) press(quarter);
      press(half);
      return { starts, quarter: !!quarter, drum: rhythm.tone === null };
    });
    ok(play.starts.length === (play.quarter ? 2 : 1) && play.starts.every(x => x.id === 'snare') && play.starts[play.starts.length - 1].roll && (!play.quarter || !play.starts[0].roll),
      `おした 音も その 楽器・2分音符は トレモロ、4分音符は 1かい（${JSON.stringify(play)}）`);
    await page.evaluate(() => rhythmStopLevel && rhythmStopLevel());
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }
  // 29-5. 楽器の 音：ぜんぶ 鳴らしても エラーに ならない（おしている あいだ・予約・トレモロ）。ちょうせいは いつもの 音
  {
    const { page, errors } = await openPage(browser, 'index.html#/rhythm', rhythmAll);
    const r = await page.evaluate(async () => {
      TamaSound.unlock();
      const bad = [];
      for (const [id, spec] of Object.entries(TamaSound.INSTRUMENTS)) {
        try {
          const now = TamaSound.now();
          TamaSound.instrumentNote(id, now + 0.01, 0.3);
          TamaSound.instrumentNote(id, now + 0.01, 0.6, { roll: true });
          const held = TamaSound.instrumentStart(id, { roll: true });
          await new Promise(res => setTimeout(res, 60));
          held.release();
          if (!spec.name || !(spec.voice ? TamaSound.INSTRUMENT_VOICES[spec.voice] : spec.hit)) bad.push(id + ' 中身');
        } catch (e) { bad.push(`${id} ${e.message}`); }
      }
      // トレモロ する 楽器（シロフォン・スネア・マラカス）。グロッケン・チェレスタ・クラベス・シンバルは しない
      const rolls = Object.entries(TamaSound.INSTRUMENTS).filter(([, s]) => s.roll).map(([id]) => id).sort().join(',');
      return { bad, rolls, count: Object.keys(TamaSound.INSTRUMENTS).length, voicesKept: !Object.keys(TamaSound.INSTRUMENT_VOICES).some(v => TamaSound.VOICES[v]) };
    });
    ok(r.bad.length === 0 && r.count === 19, `楽器 19こ ぜんぶ 鳴る（${r.bad.join(' / ')}）`);
    ok(r.rolls === 'maracas,snare,xylophone', `トレモロ する のは シロフォン・スネア・マラカス（${r.rolls}）`);
    ok(r.voicesKept, '楽器の 音色は きょくふう の 音色（VOICES）と わけて ある');
    // ちょうせいは いつもの 音
    await page.evaluate(() => rhythmPickInstrument('trumpet'));
    await page.click('.level-tab[data-group="prep"]'); await page.waitForTimeout(50);
    await page.click('#level1'); await page.waitForTimeout(300);
    await page.click('#rhythmStart'); await page.waitForTimeout(100);
    const cal = await page.evaluate(() => {
      let n = 0; const f = TamaSound.instrumentStart.bind(TamaSound);
      TamaSound.instrumentStart = (id, o) => { n++; return f(id, o); };
      rhythmPress(TamaSound.now()); rhythmRelease(TamaSound.now() + 0.05);
      return n;
    });
    ok(cal === 0, `ちょうせいは 楽器を えらんでも いつもの 音（${cal}）`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 29-6. つくる（段5。⑥）：カードを ならべて リズムを つくる → いつもの ように えんそう。
  //       手札 6まい（タイ・ふてんの カードを かならず）・タップで あいている ところへ・ドラッグで おく／うごかす／そとへ おとすと とる・
  //       おまかせ・できた → がくふ・つくりなおす・ドロップを とると あたらしい カード。8しょうせつは 2しょうせつ＋1しょうせつを じゆうに
  {
    const make18 = { ...rhythmAll, rhythm_coins_17: JSON.stringify(Array(3).fill({ image: '/img/Lmaru.png' })), rhythm_coins_18: JSON.stringify(Array(3).fill({ image: '/img/Lmaru.png' })) };
    const { page, errors } = await openPage(browser, 'index.html#/rhythm', make18);
    await setBpm(page, 200);
    ok(await page.isVisible('.level-tab[data-group="make"]') && await page.textContent('.level-tab[data-group="make"]') === '⑥ つくる', '⑥ つくる の タブ');
    await page.click('.level-tab[data-group="make"]'); await page.waitForTimeout(100);
    ok(await page.isVisible('#level19') && !(await page.isVisible('#level20')), '8ぶの6びょうしの ドロップ 3こで「つくる」が ひらく（8しょうせつは まだ）');
    await page.click('#level19'); await page.waitForTimeout(300);
    const st = () => page.evaluate(() => ({
      making: document.getElementById('rhythmScreen').classList.contains('making'),
      slots: document.querySelectorAll('#rhythmMakeSlots [data-slot]').length,
      placed: rhythm.maker ? rhythm.maker.placed.map(p => `${p.start}:${p.card.id}`).join(',') : null,
      done: document.getElementById('rhythmMakeDone').disabled,
      hand: document.querySelectorAll('#rhythmMakeHand .rm-card').length,
    }));
    const first = await st();
    const hand = await page.evaluate(() => rhythm.maker.hand.map(c => ({ from: c.from, size: c.size, cells: c.bars.flat().join(' ') })));
    ok(first.making && first.slots === 4 && first.hand === 6 && first.placed === '' && first.done && !(await page.isVisible('#rhythmStart')), `カードを ならべる 画面（4わく・手札 6まい・できたは おせない。${JSON.stringify(first)}）`);
    ok(hand.every(c => c.size === 1) && hand.some(c => c.from === 12 && /tqe|tqq|tee/.test(c.cells)) && hand.some(c => c.from === 13 && /dq/.test(c.cells)),
      `手札は 1しょうせつ・タイと ふてんの カードが かならず ある（${JSON.stringify(hand)}）`);
    // タップ：あいている はじめの ところへ
    await page.click('#rhythmMakeHand .rm-card[data-card="0"]'); await page.waitForTimeout(50);
    ok((await st()).placed === '0:0', `手札を タップすると あいている はじめの わくへ（${(await st()).placed}）`);
    // ドラッグ：手札 → 4ばんめの わく
    const drag = async (from, to) => {
      const a = await page.$eval(from, e => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
      const b = await page.$eval(to, e => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
      await page.mouse.move(...a); await page.mouse.down();
      await page.mouse.move(a[0] + 20, a[1] + 10, { steps: 3 }); await page.mouse.move(...b, { steps: 6 });
      await page.mouse.up(); await page.waitForTimeout(60);
    };
    await drag('#rhythmMakeHand .rm-card[data-card="1"]', '#rhythmMakeSlots [data-slot="3"]');
    ok((await st()).placed === '0:0,3:1', `ドラッグで すきな わくへ（${(await st()).placed}）`);
    await drag('#rhythmMakeSlots [data-placed="3"]', '#rhythmMakeSlots [data-slot="1"]');
    ok((await st()).placed === '0:0,1:1', `ならべた カードを ドラッグで うごかす（${(await st()).placed}）`);
    await drag('#rhythmMakeHand .rm-card[data-card="2"]', '#rhythmMakeSlots [data-placed="0"]');
    ok((await st()).placed === '0:2,1:1', `カードの 上に おくと いれかわる（${(await st()).placed}）`);
    await drag('#rhythmMakeSlots [data-placed="1"]', '#rhythmMakeHand');
    ok((await st()).placed === '0:2', `わくの そとへ おとすと とる（${(await st()).placed}）`);
    await page.click('#rhythmMakeSlots [data-placed="0"]'); await page.waitForTimeout(50);
    ok((await st()).placed === '', 'ならべた カードを タップすると とる');
    // おまかせ → できた → がくふ
    await page.click('#rhythmMakeAuto'); await page.waitForTimeout(50);
    const auto = await st();
    ok(auto.placed.split(',').length === 4 && !auto.done, `おまかせで ぜんぶ うまる（${auto.placed}）`);
    const made = await page.evaluate(() => JSON.stringify(rhythm.maker.placed.flatMap(p => p.card.bars)));
    await page.click('#rhythmMakeDone'); await page.waitForTimeout(300);
    const ready = await page.evaluate(() => ({ making: document.getElementById('rhythmScreen').classList.contains('making'), bars: JSON.stringify(rhythm.run.bars),
      remake: getComputedStyle(document.getElementById('rhythmRemake')).display !== 'none', tempos: document.querySelectorAll('#rhythmTempos .rhythm-tempo').length }));
    ok(!ready.making && ready.bars === made && ready.remake && ready.tempos === 2 && await page.isVisible('#rhythmStart') && /できた/.test(await page.textContent('#rhythmMessage')),
      `できた → つくった リズムの がくふで おてほん・スタート（はやさも えらべる。${JSON.stringify({ ...ready, bars: undefined })}）`);
    // つくりなおす：ならべた カードは のこる
    await page.click('#rhythmRemake'); await page.waitForTimeout(200);
    const again = await st();
    ok(again.making && again.placed === auto.placed, `つくりなおすと ならべた カードの まま もどる（${again.placed}）`);
    await page.click('#rhythmMakeDone'); await page.waitForTimeout(300);
    // ぜんぶ ぴったり → 金。つぎは あたらしい カード
    await page.click('#rhythmStart'); await page.waitForTimeout(100);
    await page.evaluate(() => {
      const run = rhythm.run, off = rhythmOffset();
      run.tl.targets.forEach(tg => { rhythmPress(run.start + tg.t + off); rhythmRelease(run.start + tg.t + (tg.end - tg.t) * 0.9 + off); });
    });
    await waitDone(page); await page.waitForTimeout(300);
    const res = await page.evaluate(() => ({ outcome: rhythm.run.outcome, made: rhythm.made, button: document.querySelector('#completionModal button[onclick="retryLevel()"]').textContent,
      drops: JSON.parse(localStorage.getItem('rhythm_coins_19') || '[]').length }));
    ok(res.outcome === 'gold' && res.made === null && res.button === 'あたらしく つくる' && res.drops === 1, `つくった リズムを えんそうして 金・ボタンは「あたらしく つくる」（${JSON.stringify(res)}）`);
    const oldHand = JSON.stringify(hand);
    await page.click('#completionModal button[onclick="retryLevel()"]'); await page.waitForTimeout(300);
    const fresh = await st();
    const newHand = await page.evaluate(() => JSON.stringify(rhythm.maker.hand.map(c => ({ from: c.from, size: c.size, cells: c.bars.flat().join(' ') }))));
    ok(fresh.making && fresh.placed === '' && newHand !== oldHand, 'つぎは あたらしい 手札で つくる');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }
  // 29-7. つくる 8しょうせつ：2しょうせつ と 1しょうせつの カードを じゆうに。はみだす ところには おけない・かさなると どける。よこながは 4しょうせつ × 2行
  {
    const make19 = { ...rhythmAll };
    for (let l = 17; l <= 19; l++) make19[`rhythm_coins_${l}`] = JSON.stringify(Array(3).fill({ image: '/img/Lmaru.png' }));
    const { page, errors } = await openPage(browser, 'index.html#/rhythm', make19);
    await page.click('.level-tab[data-group="make"]'); await page.waitForTimeout(100);
    await page.click('#level20'); await page.waitForTimeout(300);
    const r = await page.evaluate(() => {
      const m = rhythm.maker, two = m.hand.find(c => c.size === 2), one = m.hand.find(c => c.size === 1);
      const out = { sizes: m.hand.map(c => c.size).sort().join(''), slots: document.querySelectorAll('#rhythmMakeSlots [data-slot]').length };
      out.edge = rhythmMakePlace(two, 7);                      // 8しょうせつめから 2しょうせつは はみだす
      out.odd = rhythmMakePlace(two, 3);                       // 4〜5しょうせつめ（じゆうに）
      out.after = m.placed.map(p => `${p.start}+${p.card.size}`).join(',');
      rhythmMakePlace(one, 4);                                 // 5しょうせつめに 1しょうせつ → 2しょうせつの カードは どく
      out.over = m.placed.map(p => `${p.start}+${p.card.size}`).join(',');
      out.twoBars = two.bars.length === 2 && two.bars.every(b => b.length);
      return out;
    });
    ok(r.sizes === '111222' && r.slots === 8 && r.twoBars, `手札は 2しょうせつ 3まい・1しょうせつ 3まい、わくは 8（${JSON.stringify(r)}）`);
    ok(!r.edge && r.odd && r.after === '3+2' && r.over === '4+1', `はみだす ところには おけない・どこからでも おける・かさなると どける（${JSON.stringify(r)}）`);
    await page.click('#rhythmMakeAuto'); await page.waitForTimeout(50);
    await page.click('#rhythmMakeDone'); await page.waitForTimeout(300);
    const play = await page.evaluate(() => ({ bars: rhythm.run.bars.length, perRow: rhythm.run.layout.perRow, rows: rhythm.run.layout.rows }));
    ok(play.bars === 8 && play.perRow === 4 && play.rows === 2, `8しょうせつの がくふ（よこながは 4しょうせつ × 2行。${JSON.stringify(play)}）`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 8. タマのきろく：けんばんの タブは まだ出さない（びんには ドロップが入る）
  {
    const { page, errors } = await openPage(browser, 'index.html#/records/keys', unlockAll);
    const tabs = await page.$$eval('#recordsTabs button', l => l.map(b => b.textContent));
    ok(!tabs.includes('けんばん') && tabs.length === 4, `きろくの タブ（${tabs.join('・')}）`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 9. 「おと なし」は テンキーの音にも効く（音の部品が ひとつ）
  {
    const { page, errors } = await openPage(browser, 'index.html#/add', { 'tamadoro.sound.muted': 'true' });
    const played = await page.evaluate(() => {
      let count = 0;
      const ctx = TamaSound.context();
      const orig = ctx.createBufferSource.bind(ctx);
      ctx.createBufferSource = () => { count++; return orig(); };
      TamaSound.playSE({ buffer: ctx.createBuffer(1, 1, 22050) });
      TamaSound.note(60);
      return count;
    });
    ok(played === 0, 'おと なし のときは 鳴らさない');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 10. 音のデータ
  {
    const { page } = await openPage(browser, 'index.html#/');
    const r = await page.evaluate(() => ({
      c: TamaNotes.namesOf(60), cs: TamaNotes.namesOf(61), bb: TamaNotes.namesOf(70),
      high: TamaNotes.lessonName(72), esharp: TamaNotes.keyOf(2, 1), csharp: TamaNotes.keyOf(0, 1), dflat: TamaNotes.keyOf(1, -1),
    }));
    ok(r.c.join() === 'ド' && r.cs.join() === 'ド♯,レ♭' && r.bb.join() === 'ラ♯,シ♭', '黒いけんばんには 2つの名前');
    ok(r.high === 'たかいド', '1つ上のドは「たかいド」');
    ok(r.csharp === r.dflat && r.csharp === 61, 'ド♯ と レ♭ は 同じけんばん');
    ok(r.esharp === 65, 'ミ♯ は ファ（白いけんばん）');
    await page.close();
  }

  // ---------- ヘおんよみ（js/modes/bass.js）：ヘ音記号。トロンボーン・ユーフォ と チューバ ----------
  const bassAll = { ...MUSIC_ON };
  for (const id of ['bassTb', 'bassTuba']) for (let l = 1; l <= 10; l++) bassAll[`${id}_coins_${l}`] = JSON.stringify(Array(3).fill({ image: '/img/Lmaru.png' }));

  // いまの レベルを ぜんぶ こたえる（せんを かぞえる・名前の ボタン・けんばん）
  async function answerBass(page) {
    for (let guard = 0; guard < 800; guard++) {
      const s = await page.evaluate(() => {
        const r = keysLesson.run;
        if (!r || r.finished) return { done: true };
        if (!r.accepting || !r.problem) return { wait: true };
        if (r.problem.type === 'lines') return { line: r.pos + 1 };
        const m = r.problem.notes[r.pos];
        if (m === undefined) return { wait: true };
        return r.def.answer === 'name' ? { step: TamaNotes.stepOf(m) } : { midi: m };
      });
      if (s.done) return;
      if (s.wait) { await page.waitForTimeout(120); continue; }
      if (s.line) await page.click(`#keysCards .staff-line-hit[data-line="${s.line}"]`);
      else if (s.step !== undefined) await page.click(`#keysAnswers .keys-answer[data-step="${s.step}"]`);
      else await pressKey(page, s.midi);
      await page.waitForTimeout(40);
    }
  }

  // 29-2. がくふは ぜんぶ 見える（2しょうせつ × 2行）。たての せんが 拍ごとに すすむ。はじめの カウントは たいこに 出す
  {
    const { page, errors } = await openPage(browser, 'index.html#/rhythm', rhythmAll);
    await page.click('.level-tab[data-group="quarter"]'); await page.waitForTimeout(100);
    await page.click('#level5'); await page.waitForTimeout(300);
    const r = await page.evaluate(() => {
      const run = rhythm.run, tl = run.tl, L = MODES.rhythm.levels;
      const svg = document.querySelector('#rhythmLane .rh-score');
      const head = () => { const h = document.querySelector('#rhythmLane .rh-playhead'); return { t: h.getAttribute('transform'), wait: h.classList.contains('wait'), hide: h.classList.contains('hide') }; };
      const at = tick => { const p = run.layout.pos(tick); return `translate(${p.x} ${p.row * RHYTHM_ROW_H})`; };
      const ready = head();
      const bar = tl.meter.bar, c = tl.countTicks;
      rhythmPlaceHead(c + 5); const inBeat1 = head();
      rhythmPlaceHead(c + 12 + 11); const inBeat2 = head();
      rhythmPlaceHead(c + 2 * bar + 1); const row2 = head();
      rhythmPlaceHead(tl.endTick); const end = head();
      const rows = def => rhythmLayout(def, rhythmTimeline(def, rhythmMakeBars(def)), 9);
      const l9 = rows(L[9]), l3 = rows(L[2]);
      return {
        rows: svg.querySelectorAll('.rh-row').length, moved: !!svg.style.transform, notesTop: [...svg.querySelectorAll('.rh-row')].map(g => g.querySelectorAll('.rh-note').length > 0).join(','),
        ready, inBeat1: inBeat1.t === at(c) && !inBeat1.wait, inBeat2: inBeat2.t === at(c + 12), row2: row2.t === at(c + 2 * bar) && /\s192\)$/.test(row2.t), end: end.hide,
        r9: `${l9.perRow}x${l9.rows}`, r3: `${l3.perRow}x${l3.rows}`,
      };
    });
    ok(r.rows === 2 && !r.moved && r.notesTop === 'true,true', `4しょうせつが 2しょうせつ × 2行で ぜんぶ 見える（がくふは うごかない。${JSON.stringify(r)}）`);
    ok(r.ready.wait && !r.ready.hide, 'えらぶ ときは たての せんが 1拍めで うすく まつ');
    ok(r.inBeat1 && r.inBeat2, 'たての せんは 拍ごとに 1つずつ すすむ（拍の あいだは とまる）');
    ok(r.row2 && r.end, 'しょうせつ 3 からは 2行めへ。おわったら けす');
    ok(r.r9 === '3x2' && r.r3 === '2x3', `2/4 の 6しょうせつは 3＋3、5しょうせつは 2・2・1（${r.r9} / ${r.r3}）`);
    // はじめの カウント（2しょうせつ）は たいこに 1・2・3・4
    await page.click('#rhythmStart');
    await page.waitForFunction(() => document.getElementById('rhythmPad').classList.contains('counting'), null, { timeout: 5000 });
    const pad = await page.evaluate(() => ({ text: document.querySelector('#rhythmPad span').textContent, wait: document.querySelector('#rhythmLane .rh-playhead').classList.contains('wait'), running: document.getElementById('rhythmScreen').classList.contains('running') }));
    ok(/^[1-4]$/.test(pad.text) && pad.wait && pad.running, `カウントの あいだは たいこに 数・せんは まつ（${JSON.stringify(pad)}）`);
    // カウントダウンの ○：2しょうせつ ぶん（4/4 は 8こ。しょうせつの 頭は 大きめ）。左から じゅんに 光り、曲に 入ったら けす
    const dots = await page.evaluate(() => {
      const run = rhythm.run, tl = run.tl;
      const all = [...document.querySelectorAll('#rhythmCountDots .rh-cd')];
      const lit = () => all.map(d => (d.classList.contains('on') ? 1 : 0)).join('');
      const at = tick => { rhythmShowCount(tick); return lit(); };
      return {
        n: all.length, heads: all.filter(d => d.classList.contains('head')).map(d => all.indexOf(d)).join(','),
        bars: document.querySelectorAll('#rhythmCountDots .rh-cd-bar').length,
        b1: at(1), b3: at(tl.meter.pulse * 2 + 1), b6: at(tl.meter.pulse * 5 + 1), body: at(tl.countTicks + 1),
      };
    });
    ok(dots.n === 8 && dots.bars === 2 && dots.heads === '0,4', `カウントダウンの ○は 2しょうせつ ぶん・頭は 大きめ（${JSON.stringify(dots)}）`);
    ok(dots.b1 === '10000000' && dots.b3 === '11100000' && dots.b6 === '11111100' && dots.body === '00000000', `左から じゅんに 光って、曲に 入ったら けす（${dots.b1} ${dots.b3} ${dots.b6} ${dots.body}）`);
    const d3 = await page.evaluate(() => { const L = MODES.rhythm.levels; const n = def => { rhythmMakeCountDots(rhythmTimeline(def, rhythmMakeBars(def))); return document.querySelectorAll('#rhythmCountDots .rh-cd').length; }; return `${n(L[9])},${n(L[10])},${n(L[17])}`; });
    ok(d3 === '8,6,4', `2/4 は 2×4・3/4 は 3×2・6/8 は 2×2（${d3}）`);
    await page.click('#rhythmScreen .returnButton'); await page.waitForTimeout(200);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 29-3. シンコペーションは ③ 8ぶおんぷ（Lv9）。はじめは シンコペーション だらけ、ドロップを とった あとも ときどき。版 3 の データは うつす
  {
    const { page, errors } = await openPage(browser, 'index.html#/rhythm', rhythmAll);
    const r = await page.evaluate(() => {
      const L = MODES.rhythm.levels, def = L[8];
      const flood = rhythmFloodBars(def);
      const cnt = bars => bars.flat().filter(id => id === 'syn').length;
      let some = 0;
      for (let k = 0; k < 400; k++) if (rhythmUseFlood(def, true)) some++;
      let first = 0;
      for (let k = 0; k < 50; k++) if (rhythmUseFlood(def, false)) first++;
      return {
        group: def.group, label: def.label, eighth: L.filter(l => l.group === 'eighth').map(l => l.label).join('・'), more: L.some(l => l.group === 'more' && l.label === 'シンコペーション'),
        flood: flood.map(b => b.join(' ')).join(' | '), floodSyn: cnt(flood), ticks: flood.every(b => rhythmTicks(b) === 48),
        some, first, normal: L[7].flood || L[10].flood ? 'x' : '',
      };
    });
    ok(r.group === 'eighth' && r.label === 'シンコペーション' && r.eighth === 'タタ・ウタ・タウ・シンコペーション' && !r.more, `シンコペーションは ③ 8ぶおんぷの タブ（${r.eighth}）`);
    ok(r.flood === 'syn syn | syn syn | syn syn | syn q r' && r.floodSyn === 7 && r.ticks, `シンコペーション だらけの がくふ（${r.flood}）`);
    ok(r.first === 50 && r.some > 50 && r.some < 160 && r.normal === '', `はじめは いつも だらけ、ドロップを とった あとは ときどき（${r.some}/400）`);
    // はじめて（ドロップ なし）：だらけの もんだいと ことば。ずれて もういちどでも だらけの まま
    await page.evaluate(() => localStorage.removeItem('rhythm_coins_9'));
    await page.click('.level-tab[data-group="eighth"]'); await page.waitForTimeout(100);
    await page.click('#level9'); await page.waitForTimeout(300);
    const s = await page.evaluate(() => ({ flood: rhythm.run.flood, syn: rhythm.run.bars.flat().filter(id => id === 'syn').length, msg: document.getElementById('rhythmMessage').textContent }));
    ok(s.flood && s.syn === 7 && /シンコペーション だらけ/.test(s.msg), `はじめての シンコペーションは だらけ（${JSON.stringify(s)}）`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();

    // 版 3 → 4：Lv13（シンコペーション）→ Lv9、Lv9〜12 → Lv10〜13 に ドロップ・タイム・きろくを うつす（消さない）
    const old = { ...MUSIC_ON, 'tamadoro.rhythm.dataVersion': '3', 'tamadoro.rhythm.stamps': JSON.stringify({ v: 3, levels: { 5: [80] } }) };
    [8, 9, 10, 11, 12, 13].forEach(l => { old[`rhythm_coins_${l}`] = JSON.stringify(Array(l).fill({ image: '/img/Lmaru.png' })); });
    old.rhythm_level_13_best_time = '12345';
    old['tamadoro.log.v1'] = JSON.stringify([{ mode: 'rhythm', level: 13, t: 1 }, { mode: 'rhythm', level: 9, t: 2 }, { mode: 'rhythm', level: 5, t: 3 }]);
    const m = await openPage(browser, 'index.html#/rhythm', old);
    const after = await m.page.evaluate(() => ({
      coins: [8, 9, 10, 11, 12, 13].map(l => JSON.parse(localStorage.getItem(`rhythm_coins_${l}`) || '[]').length).join(','),
      best: localStorage.getItem('rhythm_level_9_best_time'), best13: localStorage.getItem('rhythm_level_13_best_time'),
      log: JSON.parse(localStorage.getItem('tamadoro.log.v1')).filter(e => e.mode === 'rhythm' && e.t).map(e => e.level).join(','), // t は テストで 入れた きろく（ドロップの とりこみ ぶんは のぞく）
      v: localStorage.getItem('tamadoro.rhythm.dataVersion'), stamps: rhythmStamps(5).join(),
    }));
    ok(after.coins === '8,13,9,10,11,12' && after.best === '12345' && after.best13 === null && after.log === '9,10,5' && after.v === '4' && after.stamps === '80',
      `まえの 版の ドロップ・タイム・きろく・スタンプを うつす（${JSON.stringify(after)}）`);
    ok(m.errors().length === 0, `エラーなし ${m.errors().join(' / ')}`);
    await m.page.close();
  }

  // 30. ヘおんよみ（トロンボーン・ユーフォ／チューバ）は お休み中：へやの ボタンは かくれていて、URL で ひらける。
  //     名前は ド3 の 段が「ただの ド」、ほかの 画面では もとに もどる
  {
    const { page, errors } = await openPage(browser, 'index.html#/music', bassAll);
    ok(!(await page.isVisible('#musicBassTb')) && !(await page.isVisible('#musicBassTuba')), 'ヘおんよみ（トロンボーン・ユーフォ／チューバ）の ボタンは かくれている（お休み中）');
    await page.evaluate(() => { location.hash = '#/bassTb'; }); await page.waitForTimeout(300);
    ok(await page.evaluate(() => location.hash) === '#/bassTb' && await page.isVisible('#openingScreen .title-bassTb'), 'トロンボーン・ユーフォ の レベル選択（タイトル）');
    ok((await page.$$('.select-level-buttons button')).length === 9, 'トロンボーン・ユーフォ は しくみ ＋ Lv1〜Lv8');
    await page.click('#level2'); await page.waitForTimeout(300);
    const names = await page.evaluate(() => ({
      home: TamaNotes.home, kind: TamaStaff.kind,
      names: [29, 36, 43, 48, 53, 60, 65].map(m => TamaNotes.lessonName(m)).join(' '),
      clef: !!document.querySelector('#keysCards .staff-clef.bass'), label: document.querySelector('#keysCards svg.staff').getAttribute('aria-label'),
      y: [TamaStaff.y(43), TamaStaff.y(53), TamaStaff.y(60), TamaStaff.y(29)], line: [43, 45, 53, 60].map(m => TamaStaff.onLine(m)),
    }));
    ok(names.home === 3 && names.kind === 'bass' && names.names === 'ひくいひくいファ ひくいド ひくいソ ド ファ たかいド たかいファ',
      `名前：ド3 の 段が「ド」、上は たかい、下は ひくい・ひくいひくい ${names.names}`);
    ok(names.clef && names.label.includes('ヘ音記号'), '五線は ヘ音記号');
    ok(names.y.join() === '180,120,80,260' && names.line.join() === 'true,false,true,true',
      `ヘ音記号の 高さ：いちばん下の せんが ひくいソ、4ほんめが ファ、上の かせん 1本が たかいド、下の かせん 4本が ひくいひくいファ ${JSON.stringify(names)}`);
    await page.evaluate(() => { location.hash = '#/music'; }); await page.waitForTimeout(300);
    ok(await page.evaluate(() => TamaNotes.home === 4 && TamaStaff.kind === 'treble' && TamaNotes.lessonName(60) === 'ド'), 'ほかの 画面へ いくと ト音記号・まんなかの ド に もどる');
    await page.evaluate(() => { location.hash = '#/bassTuba'; }); await page.waitForTimeout(300);
    ok(await page.isVisible('#openingScreen .title-bassTuba') && (await page.$$('.select-level-buttons button')).length === 10, 'チューバ は しくみ ＋ Lv1〜Lv9');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 31. しくみ（ヘ音記号）：せんを かぞえる → ファの せん → ひくいソ から のぼる・くだる
  {
    const { page, errors } = await openPage(browser, 'index.html#/bassTb', bassAll);
    await page.click('#level1'); await page.waitForTimeout(300);
    const deck = await page.evaluate(() => keysLesson.run.deck.map(p => p.key));
    ok(deck.length === 7 && deck[0] === 'せんは5ほん' && deck[1] === 'ファ' && deck[2] === 'ひくいソ' && deck[3] === 'ひくいソひくいラひくいシドレミファソ', `しくみの ながれ ${deck.join(' / ')}`);
    await answerBass(page);
    await page.waitForTimeout(400);
    ok(await page.$eval('#completionModal', e => e.style.display) === 'flex', 'しくみ クリア');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 32. まえはんは 名前の ボタン（ド〜シ。オクターブは とわない）。けんばんは 鳴るだけ。正解すると その 高さの けんばんが 光って 名前
  {
    const { page, errors } = await openPage(browser, 'index.html#/bassTb', bassAll);
    await page.click('#level2'); await page.waitForTimeout(300);
    ok((await page.$$eval('#keysAnswers .keys-answer', l => l.map(b => b.textContent))).join(' ') === 'ド レ ミ ファ ソ ラ シ', '名前の ボタン ド〜シ');
    const first = await page.evaluate(() => ({ m: keysLesson.run.problem.notes[0], dango: !!keysLesson.run.problem.dango, beckon: !!keysLesson.run.problem.beckon, msg: document.getElementById('keysMessage').textContent }));
    ok(first.dango && !first.beckon && first.msg.includes('なまえの ボタン'), `おだんごの お手本は ボタンで（けんばんの わっかは 出さない）${JSON.stringify(first)}`);
    await pressKey(page, first.m); await page.waitForTimeout(100);
    ok(await page.evaluate(() => keysLesson.run.pos === 0 && problemState.mistakeCount === 0), 'けんばんを おしても こたえに ならない（鳴るだけ）');
    const wrongStep = await page.evaluate(m => (TamaNotes.stepOf(m) + 1) % 7, first.m);
    await page.click(`#keysAnswers .keys-answer[data-step="${wrongStep}"]`); await page.waitForTimeout(100);
    ok(await page.evaluate(() => problemState.mistakeCount === 1 && /^(ド|レ|ミ|ファ|ソ|ラ|シ)$/.test(problemState.mistakes[0].correct)), 'ちがう 名前は まちがい（せいかいは オクターブ なしの 名前）');
    await page.click(`#keysAnswers .keys-answer[data-step="${await page.evaluate(m => TamaNotes.stepOf(m), first.m)}"]`); await page.waitForTimeout(100);
    const hit = await page.evaluate(m => ({ pos: keysLesson.run.pos, balloon: (document.querySelector(`#keysKeyboard .tk-balloon[data-midi="${m}"]`) || {}).textContent, name: TamaNotes.lessonName(m) }), first.m);
    ok(hit.pos === 1 && hit.balloon === hit.name, `正解すると つぎの おだんご へ。けんばんの その 高さに 名前（${hit.balloon}）`);
    await answerBass(page);
    await page.waitForTimeout(400);
    ok(await page.$eval('#completionModal', e => e.style.display) === 'flex', 'Lv1 クリア（名前の ボタン）');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 33. うしろはんは けんばんで 高さまで（同じ 名前でも オクターブが ちがうと まちがい）。トロンボーン・ユーフォ の そとの おと・メロディ
  {
    const { page, errors } = await openPage(browser, 'index.html#/bassTb', bassAll);
    await page.click('#level6'); await page.waitForTimeout(300);
    const outer = await page.evaluate(() => ({ notes: [...new Set(keysLesson.run.deck.flatMap(p => p.notes))].sort((a, b) => a - b).join(), star: document.querySelectorAll('#keysKeyboard .tk-mark').length,
      starKey: Number((document.querySelector('#keysKeyboard .tk-mark') || { parentElement: { dataset: {} } }).parentElement.dataset.midi) }));
    ok(outer.notes === '41,57,59,60,62,64,65' && outer.star === 1 && outer.starKey === 60, `そとの おと：ひくいファ と うえの おと（たかいファ まで）。まんなかの ド に ★ ${JSON.stringify(outer)}`);
    await page.click('#keysScreen .returnButton'); await page.waitForTimeout(300);
    await page.click('#level8'); await page.waitForTimeout(300);
    ok((await page.$$('#keysAnswers .keys-answer')).length === 0, 'けんばんで こたえる レベルは ボタンなし');
    const m = await expected(page);
    const other = m + 12 <= 65 ? m + 12 : m - 12; // ひくいファ〜たかいファ の なかで 1オクターブ ちがい
    await pressKey(page, other); await page.waitForTimeout(100);
    ok(await page.evaluate(() => problemState.mistakeCount) === 1, '同じ 名前でも オクターブが ちがうと まちがい');
    await answerBass(page);
    await page.waitForTimeout(400);
    ok(await page.$eval('#completionModal', e => e.style.display) === 'flex', 'Lv7 ファ〜ファ クリア');
    await page.click('#completionModal >> text=もんだいをえらぶ').catch(() => {}); await page.waitForTimeout(300);
    await page.evaluate(() => { location.hash = '#/music'; }); await page.waitForTimeout(200);
    await page.evaluate(() => { location.hash = '#/bassTb'; }); await page.waitForTimeout(300);
    await page.click('#level9'); await page.waitForTimeout(300);
    const melody = await page.evaluate(() => keysLesson.run.deck.flatMap(p => p.notes));
    ok(melody.length > 0 && melody.every(n => n >= 45 && n <= 60), `メロディは 1オクターブ 下（ひくいラ〜たかいド）${Math.min(...melody)}〜${Math.max(...melody)}`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 34. チューバ：下の かせん（ひくいひくいファ まで）・ベースの うごき・せまい 画面
  {
    const { page, errors } = await openPage(browser, 'index.html#/bassTuba', bassAll);
    await page.click('#level7'); await page.waitForTimeout(300);
    const low = await page.evaluate(() => ({ notes: [...new Set(keysLesson.run.deck.flatMap(p => p.notes))].sort((a, b) => a - b).join(),
      height: Number(document.querySelector('#keysCards svg.staff').getAttribute('viewBox').split(' ')[3]), star: document.querySelectorAll('#keysKeyboard .tk-mark').length }));
    ok(low.notes === '29,31,33,35,36,38' && low.height > 260 && low.star === 0, `もっと したの おと：ひくいひくいファ〜ひくいレ（かせん 4本 まで。五線の 絵が 下に のびる）${JSON.stringify(low)}`);
    await answerBass(page);
    await page.waitForTimeout(400);
    ok(await page.$eval('#completionModal', e => e.style.display) === 'flex', 'Lv6 もっと したの おと クリア');
    await page.evaluate(() => { location.hash = '#/music'; }); await page.waitForTimeout(200);
    await page.evaluate(() => { location.hash = '#/bassTuba'; }); await page.waitForTimeout(300);
    await page.click('#level10'); await page.waitForTimeout(300);
    const line = await page.evaluate(() => ({ n: keysLesson.run.deck.length, notes: keysLesson.run.deck.flatMap(p => p.notes), multi: keysLesson.run.deck.every(p => p.notes.length >= 2) }));
    ok(line.n === 10 && line.multi && line.notes.every(n => n >= 29 && n <= 50), `ベースの うごき 10もん（ひくいひくいファ〜レ）`);
    await answerBass(page);
    await page.waitForTimeout(400);
    ok(await page.$eval('#completionModal', e => e.style.display) === 'flex', 'Lv9 ベースの うごき クリア');
    // せまい 画面では つかわない けんばんを 見せない（ひくいひくいファ〜レ の 白 13こ）
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => { location.hash = '#/music'; }); await page.waitForTimeout(200);
    await page.evaluate(() => { location.hash = '#/bassTuba'; }); await page.waitForTimeout(300);
    await page.click('#level9'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => document.querySelectorAll('#keysKeyboard .tk-white-key').length) === 13, 'せまい 画面の チューバ Lv8 は 白 13こ');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // ---------- おんぷよみ／ヘおん（js/modes/notes-bass.js）：ト音記号の おんぷよみ を ヘ音記号に。ふつうの けんばんで ----------
  const nbAll = { ...MUSIC_ON };
  for (let l = 1; l <= 9; l++) nbAll[`notesBass_coins_${l}`] = JSON.stringify(Array(3).fill({ image: '/img/Lmaru.png' }));

  // 35. へやの ボタン → レベル選択。しくみ（だい2かんの ド 〜 たかいド）
  {
    const { page, errors } = await openPage(browser, 'index.html#/music', nbAll);
    await page.click('#musicNotesBass'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => location.hash) === '#/notesBass' && await page.isVisible('#openingScreen .title-notesBass'), 'おんぷよみ ヘおん の レベル選択（タイトル）');
    ok((await page.$$eval('.select-level-buttons button', l => l.map(b => b.textContent).join(','))) === 'しくみ,Lv1 あいだの おだんご,Lv2 せんの おだんご,Lv3 おだんご まぜ,Lv4 おだんごの つづき,Lv5 ド〜ド,Lv6 うえの おと,Lv7 したの おと,Lv8 メロディ,マスタークラス1,マスタークラス2,マスタークラス3,マスタークラス4',
      'レベルは しくみ ＋ Lv1〜Lv8（ト音記号と 同じ ならび）＋ マスタークラス1〜4（左手）');
    await page.click('#level1'); await page.waitForTimeout(300);
    const tour = await page.evaluate(() => ({ deck: keysLesson.run.deck.map(p => p.key), notes: keysLesson.run.deck[2].notes.join(), home: TamaNotes.home, kind: TamaStaff.kind,
      sing: keysLesson.run.def.sing, start: keysLesson.run.deck[1].say }));
    ok(tour.home === 3 && tour.kind === 'bass' && tour.sing, 'ヘ音記号・ド3 が「ド」・けんばんを おすと うたう');
    ok(tour.deck.slice(0, 4).join(' / ') === 'せんは5ほん / ド / ドレミファソラシたかいド / たかいドシラソファミレド' && tour.notes === '48,50,52,53,55,57,59,60' && tour.start.includes('2つめの あいだ'),
      `しくみ：せんを かぞえる → だい2かんの ド → ド〜たかいド を のぼる・くだる ${tour.deck.join(' / ')}`);
    await answerBass(page);
    await page.waitForTimeout(400);
    ok(await page.$eval('#completionModal', e => e.style.display) === 'flex', 'しくみ クリア');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 36. おだんご：あいだの ド・ミ・ソ（C）→ せんの レ・ファ・ラ（Dm）。ト音記号と 線・あいだ が 入れかわる。けんばんで こたえる
  {
    const { page, errors } = await openPage(browser, 'index.html#/notesBass', nbAll);
    await page.click('#level2'); await page.waitForTimeout(300);
    const lv1 = await page.evaluate(() => ({ dango: keysLesson.run.deck.find(p => p.dango), buttons: document.querySelectorAll('#keysAnswers .keys-answer').length,
      onLine: [48, 52, 55, 50, 53, 57].map(m => TamaStaff.onLine(m)).join() }));
    ok(lv1.dango.notes.join() === '48,52,55' && lv1.dango.chord === 'C' && lv1.buttons === 0 && lv1.onLine === 'false,false,false,true,true,true',
      `Lv1 は あいだの ド・ミ・ソ（C）。レ・ファ・ラ は せんの 上。名前の ボタンは なし（けんばんで）${JSON.stringify(lv1.dango)}`);
    await answerBass(page);
    await page.waitForTimeout(400);
    ok(await page.$eval('#completionModal', e => e.style.display) === 'flex', 'Lv1 あいだの おだんご クリア');
    await page.evaluate(() => { location.hash = '#/music'; }); await page.waitForTimeout(200);
    await page.evaluate(() => { location.hash = '#/notesBass'; }); await page.waitForTimeout(300);
    await page.click('#level3'); await page.waitForTimeout(300);
    const lv2 = await page.evaluate(() => keysLesson.run.deck.find(p => p.dango));
    ok(lv2.notes.join() === '50,53,57' && lv2.chord === 'Dm', 'Lv2 は せんの レ・ファ・ラ（Dm）');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 37. はんい：ひくいファ（下第1間）〜 たかいミ（上第2線）。うえの おと・したの おと・メロディ
  {
    const { page, errors } = await openPage(browser, 'index.html#/notesBass', nbAll);
    const ranges = await page.evaluate(() => {
      const notesOf = level => [...new Set(MODES.notesBass.levels[level].dangos.flatMap(d => d.notes).concat(MODES.notesBass.levels[level].singles))].sort((a, b) => a - b).join();
      const all = MODES.notesBass.levels.flatMap(l => (l.notes || []).concat(l.singles || [], (l.dangos || []).flatMap(d => d.notes)));
      return { up: notesOf(6), down: notesOf(7), low: Math.min(...all), high: Math.max(...all), names: [41, 64].map(m => { TamaNotes.home = 3; return TamaNotes.lessonName(m); }).join(' ') };
    });
    ok(ranges.up === '55,57,59,60,62,64' && ranges.down === '41,43,45,47,48,50' && ranges.low === 41 && ranges.high === 64 && ranges.names === 'ひくいファ たかいミ',
      `うえの おと（ソ〜たかいミ）・したの おと（ひくいファ〜レ）。はんいは ひくいファ〜たかいミ ${JSON.stringify(ranges)}`);
    await page.click('#level9'); await page.waitForTimeout(300);
    const melody = await page.evaluate(() => keysLesson.run.deck.flatMap(p => p.notes));
    ok(melody.length > 0 && melody.every(n => n >= 41 && n <= 64), `メロディは はんいの 中（${Math.min(...melody)}〜${Math.max(...melody)}）`);
    await answerBass(page);
    await page.waitForTimeout(400);
    ok(await page.$eval('#completionModal', e => e.style.display) === 'flex', 'Lv8 メロディ クリア');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 38. 五線：全音符・2ぶ音符・和音・2ぶ／全きゅうふ（ヘおん マスタークラスの 左手の じゅんび。js/staff.js の イベント）
  {
    const { page, errors } = await openPage(browser, 'index.html#/music', MUSIC_ON);
    const r = await page.evaluate(() => {
      const box = document.createElement('div');
      const draw = svg => { box.innerHTML = svg; return box; };
      TamaStaff.kind = 'bass';
      // '●○●●' は いままでどおり（4ぶ音符 1つは note、きゅうふは rest）
      const asText = TamaStaff.bar('●○●●', [48, 52, 55], 100, 50);
      const same = asText === TamaStaff.note(48, 100, 0, 'next') + TamaStaff.rest(150, 0) + TamaStaff.note(52, 200, 1, 'next') + TamaStaff.note(55, 250, 2, 'next');
      const ev = TamaStaff.events('●○●●', [48, 52, 55]).map(e => (e.rest ? 'r' : e.notes.join('+'))).join(' ');
      // 全音符の 和音（ドミソ）：玉 3つ・白い 穴 3つ・ぼう なし
      const whole = draw(TamaStaff.bar([{ notes: [48, 52, 55], beats: 4 }], [], 100, 50));
      const w = { heads: whole.querySelectorAll('.staff-head.whole').length, holes: whole.querySelectorAll('.staff-hole').length, stems: whole.querySelectorAll('.staff-stem').length, groups: whole.querySelectorAll('.staff-note.chord').length };
      // ズン（2ぶの ド）・チャッ（2ぶの ミソ）：音符の まとまり 2つ（data-i 0・1）・白い 穴 3つ・ぼう 2本
      const zun = draw(TamaStaff.bar([{ notes: [48], beats: 2 }, { notes: [52, 55], beats: 2 }], [], 100, 50, { first: 5 }));
      const z = { ids: [...zun.querySelectorAll('.staff-note')].map(g => g.dataset.i).join(), holes: zun.querySelectorAll('.staff-hole').length, stems: zun.querySelectorAll('.staff-stem').length };
      // 2度（ファ・ソ）は 玉を よこに ずらす
      const second = draw(TamaStaff.bar([{ notes: [53, 55], beats: 2 }, { rest: true, beats: 2 }], [], 100, 50));
      const xs = [...second.querySelectorAll('.staff-head')].map(e => Number(e.getAttribute('cx')));
      const s2 = { dx: Math.abs(xs[0] - xs[1]), half: second.querySelectorAll('.staff-rest.long .staff-rest-block').length };
      // 全きゅうふ・拍の かず・ぜんぶの がくふ（data-i は 音符の まとまり、data-r は きゅうふで かぞえる）
      const bars = [
        { chord: 'C', rhythm: [{ notes: [48, 52, 55], beats: 4 }] },
        { chord: 'G7', rhythm: [{ notes: [47], beats: 2 }, { notes: [53, 55], beats: 2 }] },
        { chord: 'C', rhythm: [{ rest: true, beats: 4 }] },
        { chord: 'C', notes: [48, 52, 55], rhythm: '●●●○' },
      ];
      const score = draw(TamaStaff.score(bars, { perRow: 4 }));
      const sc = { ids: [...score.querySelectorAll('.staff-note')].map(g => g.dataset.i).join(), rests: [...score.querySelectorAll('.staff-rest')].map(g => g.dataset.r).join(),
        beats: bars.map(b => TamaStaff.beatsOf(b.rhythm)).join(), bars: score.querySelectorAll('.staff-bar').length };
      const counts = draw(`<svg>${TamaStaff.counts([{ notes: [48], beats: 2 }, { rest: true, beats: 2 }], 100, 50)}</svg>`);
      const cn = [...counts.querySelectorAll('.staff-count')].map(t => (t.classList.contains('rest') ? '休' : t.textContent)).join('');
      TamaStaff.kind = 'treble';
      return { same, ev, w, z, s2, sc, cn };
    });
    ok(r.same && r.ev === '48 r 52 55', `'●○●●' の 小節は いままでと 同じ 絵（${r.ev}）`);
    ok(r.w.heads === 3 && r.w.holes === 3 && r.w.stems === 0 && r.w.groups === 1, `全音符の 和音：白い 玉 3つ・ぼう なし ${JSON.stringify(r.w)}`);
    ok(r.z.ids === '5,6' && r.z.holes === 3 && r.z.stems === 2, `2ぶ音符：ズン（ド）・チャッ（ミソ）は 音符の まとまり 2つ ${JSON.stringify(r.z)}`);
    ok(r.s2.dx === 24 && r.s2.half === 1, `2度の 和音は 玉を よこに ずらす・2ぶきゅうふ ${JSON.stringify(r.s2)}`);
    ok(r.sc.ids === '0,1,2,3,4,5' && r.sc.rests === '0,1' && r.sc.beats === '4,4,4,4' && r.sc.bars === 5, `ぜんぶの がくふ：音符と きゅうふの ばんごう・小節の 拍・小節線（さいごは 2本） ${JSON.stringify(r.sc)}`);
    ok(r.cn === '12休休', `拍の かず：2ぶきゅうふの 拍は うすく（${r.cn}）`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 39. ヘおん マスタークラス（左手）：js/left-hand.js の ルール（docs/handoff-music.md）で つくった 左手を たしかめる
  {
    const { page, errors } = await openPage(browser, 'index.html#/', MUSIC_ON);
    const r = await page.evaluate(() => {
      const out = { songs: 0, problems: [] };
      const bad = (stage, what) => { if (out.problems.length < 8) out.problems.push(`段階${stage}：${what}`); };
      // 和音の 進行：白い けんばんだけ、6〜8小節は S → D → T、D → S は ない
      Object.entries(TamaLeftHand.SONGS).forEach(([family, spec]) => {
        const minor = TamaSongs.STYLES.find(s => s.id === spec.style).key === 'Am';
        const fn = c => { const root = TamaSongs.parse(c).root; const d = minor ? 4 : 7; return root === d ? 'D' : [5, 2].includes(root) ? 'S' : 'T'; };
        const f = spec.chords.map(fn);
        if (f.slice(5).join('') !== 'SDT') bad(0, `${family} の おわりが S→D→T でない ${spec.chords.join(' ')}`);
        f.forEach((x, i) => { if (i > 0 && f[i - 1] === 'D' && x === 'S') bad(0, `${family} に D→S`); });
        spec.chords.forEach(c => { const q = TamaSongs.parse(c); q.intervals.forEach(iv => { if (!TamaLeftHand.white(q.root + iv)) bad(0, `${family} の ${c} に 黒い けんばん`); }); });
      });
      for (let stage = 1; stage <= 4; stage++) {
        for (let k = 0; k < 40; k++) {
          const song = TamaLeftHand.make(stage);
          out.songs++;
          const minor = song.style.key === 'Am';
          const ev = [];
          song.lh.forEach((bar, bi) => { let pos = 0; bar.events.forEach(e => { if (!e.rest) ev.push({ t: bi * 4 + pos, m: e.notes[0], beats: e.beats, bar: bi, first: pos === 0 }); pos += e.beats; }); });
          if (!(song.lh[0].kind === 'REST' && song.lh[1].kind === 'REST')) bad(stage, '1〜2小節が やすみ でない');
          ev.forEach(e => {
            if (e.m < 41 || e.m > 59 || !TamaLeftHand.white(e.m)) bad(stage, `はんい ${e.m}`);
            if (e.first && e.bar < 6 && e.m % 12 !== TamaSongs.parse(song.lh[e.bar].chord).root) bad(stage, `${e.bar + 1}小節めの 1拍めが ねもと でない`);
          });
          ev.slice(1).forEach((e, i) => {
            const d = Math.abs(e.m - ev[i].m);
            if (d > 7) bad(stage, `とびが 5度より 大きい ${ev[i].m}→${e.m}`);
            if (e.bar === ev[i].bar && e.beats === 1 && ev[i].beats === 1 && d > 4) bad(stage, `4ぶどうしが 3度より 大きい ${ev[i].m}→${e.m}`);
            if (TamaLeftHand.outerFaults(song.phrases, ev[i].t, ev[i].m, e.t, e.m)) bad(stage, `外声の 禁則 拍${e.t}`);
          });
          const b7 = song.lh[6].events, b8 = song.lh[7].events;
          if (b7[0].notes[0] % 12 !== (minor ? 4 : 7) || b7[b7.length - 1].notes[0] % 12 !== (minor ? 4 : 7)) bad(stage, '7小節めが V の ねもとで はじまって おわらない');
          if (b8[0].notes[0] % 12 !== (minor ? 9 : 0) || song.lh[7].kind !== 'QQH' || b8.some((e, i) => i > 0 && e.notes[0] === b8[i - 1].notes[0])) bad(stage, '8小節め');
          const kinds = song.lh.slice(2, 6).map(b => b.kind);
          if (!kinds.some(x => x === 'HQQ' || x === 'QQH')) bad(stage, `全・2ぶ ばかり ${kinds.join(',')}`);
          if (kinds.filter(x => x === 'Q').length > 1) bad(stage, '4ぶ×4 が 2つ いじょう');
          if (stage < 3 && kinds.includes('Q')) bad(stage, '段階1・2 に 4ぶ×4');
          // 右手の 終止：7小節めの さいごの 音から 8小節めの はじめの 主音へ 2度
          const p7 = song.phrases[6], p8 = song.phrases[7];
          if (p8.rhythm[0] === '●' && p7.rhythm.endsWith('●') && p8.notes[0] % 12 === (minor ? 9 : 0) && Math.abs(p8.notes[0] - p7.notes[p7.notes.length - 1]) > 2) bad(stage, '右手の 終止が 2度で ない');
          if (!TamaLeftHand.STAGES[stage].families.includes(song.family)) bad(stage, `系統 ${song.family}`);
        }
      }
      return out;
    });
    ok(r.songs === 160 && r.problems.length === 0, `左手の ルール（160曲：はんい・1拍めの ねもと・とび・4ぶの とび・外声の 禁則・完全終止・8小節め・リズム・右手の 終止・和音の 進行）${r.problems.join(' / ')}`);
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  // 40. ヘおん マスタークラス：れんしゅう（1小節ずつ）→ とおし えんそう（はじめの 2小節は メロディだけ・まって くれる 右手）→ ききくらべ
  {
    const unlock = { ...nbAll };
    for (let l = 1; l <= 13; l++) unlock[`notesBass_coins_${l}`] = JSON.stringify(Array(5).fill({ image: '/img/Lmaru.png' }));
    const { page, errors } = await openPage(browser, 'index.html#/notesBass', unlock);
    const labels = await page.$$eval('.select-level-buttons button', l => l.map(b => b.textContent));
    ok(labels.length === 13 && labels.slice(9).join() === 'マスタークラス1,マスタークラス2,マスタークラス3,マスタークラス4', `マスタークラス 1〜4（${labels.slice(9).join(',')}）`);
    ok(await page.evaluate(() => MODES.notesBass.coinsToUnlock(10) === 5 && MODES.notesBass.coinsToUnlock(11) === 3), 'マスタークラス1 は Lv8 の ドロップ 5こで ひらく');
    // 曲は ランダム。はじめの 左手の 音の あいだに 右手が のばしている だけ（あたらしい メロディの 音が ない）の 曲も ある（100曲に 6曲くらい）。
    //   その ときは 鳴らす メロディが ないので、下の「メロディが 鳴る」を たしかめられる 曲（あたらしい 音が ある 曲）を えらんで おく
    await page.evaluate(() => {
      const make = keysLeftSongDeck;
      window.keysLeftSongDeck = def => {
        let deck;
        for (let i = 0; i < 100; i++) {
          deck = make(def);
          const p = deck[0]; const ons = []; let b = 0;
          p.rhythm.forEach(e => { if (!e.rest) ons.push(b); b += e.beats; });
          ons.push(b);
          const bar = p.leftBar * 4;
          if (keysLeftMelody(deck.song).some(n => n.t >= bar + ons[0] && n.t < bar + ons[1])) break;
        }
        return deck;
      };
    });
    await page.click('#level11'); await page.waitForTimeout(300);
    const start = await page.evaluate(() => ({ deck: keysLesson.run.deck.length, left: keysLesson.run.song.left, stage: keysLesson.run.song.stage, kb: keysVoice('melody'),
      clef: !!document.querySelector('#keysCards .staff-clef.bass'), counts: document.querySelectorAll('#keysCards .staff-count').length, msg: document.getElementById('keysMessage').textContent }));
    ok(start.deck === 6 && start.left && start.stage === 2 && start.kb === 'piano' && start.clef && start.counts === 4 && start.msg.includes('3/8小節め'),
      `れんしゅうは 3〜8小節の 左手 6もん（ヘ音記号・拍の かず・けんばんは ピアノ）${JSON.stringify(start)}`);
    // れんしゅう中も 左手を ひくたびに、つぎの 左手の 音までの 右手（メロディ）が その ばで 鳴る（ひきおわってから 鳴らしなおさない）
    await page.evaluate(() => {
      window.notes = []; window.replays = 0;
      const note = TamaSound.note.bind(TamaSound); TamaSound.note = (m, o = {}) => { window.notes.push(m); return note(m, o); };
      const bars = keysLeftPlayBars; window.keysLeftPlayBars = (...a) => { window.replays++; return bars(...a); };
    });
    await page.waitForFunction(() => keysLesson.run.accepting, null, { timeout: 10000 });
    const seg = await page.evaluate(() => {
      const r = keysLesson.run; const p = r.problem; const ons = []; let b = 0;
      p.rhythm.forEach(e => { if (!e.rest) ons.push(b); b += e.beats; });
      ons.push(b); // さいごの 音は 小節の おわりまで
      const mel = keysLeftMelody(r.song); const bar = p.leftBar * 4;
      return { m: p.notes[0], first: mel.filter(n => n.t >= bar && n.t < bar + ons[1]).map(n => n.m), later: mel.filter(n => n.t >= bar + ons[1] && n.t < bar + 4).map(n => n.t),
        wait: (ons[1] - ons[0]) * keysBeat(), bar };
    });
    await pressKey(page, seg.m); await page.waitForTimeout(seg.wait * 1000 + 300);
    const firstHeard = await page.evaluate(() => window.notes.slice());
    ok(seg.first.length > 0 && seg.first.every(m => firstHeard.includes(m)), `左手の 1音めで、つぎの 左手の 音までの メロディ（${seg.first.join(',')}）が 鳴る → ${firstHeard.join(',')}`);
    const count = firstHeard.length;
    await page.waitForTimeout(700);
    ok(await page.evaluate(n => window.notes.length === n, count), 'つぎの 左手を ひくまで 右手は まつ');
    for (let guard = 0; guard < 20; guard++) {
      const st = await page.evaluate(() => { const r = keysLesson.run; return { acc: r.accepting, m: r.problem.notes[r.pos], idx: r.index, last: r.pos === r.problem.notes.length - 1 }; });
      if (st.idx > 1) break;
      if (!st.acc) { await page.waitForTimeout(100); continue; }
      await pressKey(page, st.m);
      if (st.last) {
        // テンポよく：さいごの 音から すぐに つぎの 小節（もういちど 鳴らして またない）
        const t0 = Date.now();
        await page.waitForFunction(() => keysLesson.run.index > 1 && keysLesson.run.accepting, null, { timeout: 5000 });
        const ms = Date.now() - t0;
        ok(ms < 1000, `さいごの 音から つぎの 小節まで ${ms}ms（1びょう より みじかい）`);
      }
      await page.waitForTimeout(40);
    }
    await page.waitForTimeout(4 * await page.evaluate(() => keysBeat()) * 1000); // さいごの 音の メロディは つぎの 小節が 出ても 鳴る
    const heard = await page.evaluate(() => { const song = keysLesson.run.song; const mel = keysLeftMelody(song).filter(n => n.t >= 8 && n.t < 12).map(n => n.m); return { all: mel.every(m => window.notes.includes(m)), replays: window.replays }; });
    ok(heard.all && heard.replays === 0, `1小節 ひくと その 小節の メロディが ぜんぶ 鳴り、ひきおわってから 鳴らしなおさない ${JSON.stringify(heard)}`);
    // れんしゅうを ぜんぶ → とおし えんそう
    for (let guard = 0; guard < 400; guard++) {
      const st = await page.evaluate(() => { const r = keysLesson.run; return { type: r.problem && r.problem.type, acc: r.accepting, m: r.problem ? r.problem.notes[r.pos] : null }; });
      if (st.type === 'leftperform') break;
      if (!st.acc || st.m == null) { await page.waitForTimeout(120); continue; }
      await pressKey(page, st.m); await page.waitForTimeout(30);
    }
    const perform = await page.evaluate(() => ({ acc: keysLesson.run.accepting, msg: document.getElementById('keysMessage').textContent, systems: document.querySelectorAll('#keysCards .grand-row').length,
      treble: document.querySelectorAll('#keysCards .grand-row .lh-melody .staff-clef:not(.bass)').length, bass: document.querySelectorAll('#keysCards .grand-row .lh-bass .staff-clef.bass').length,
      bassNotes: document.querySelectorAll('#keysCards .lh-bass .staff-note').length, notes: keysLesson.run.problem.notes.length, stage: document.getElementById('keysScreen').classList.contains('on-stage') }));
    ok(!perform.acc && perform.msg.includes('メロディだけ') && perform.systems === 2 && perform.treble === 2 && perform.bass === 2 && perform.bassNotes === perform.notes && perform.stage,
      `とおし えんそう：大譜表（1つの 絵に 上 ＝ 右手 ト音記号・下 ＝ 左手 ヘ音記号）。はじめの 2小節は メロディだけ（うけつけない）${JSON.stringify(perform)}`);
    // 大譜表：行頭の 大括弧、小節線は 上の 五線から 下の 五線まで つらぬく
    const grand = await page.evaluate(() => [...document.querySelectorAll('#keysCards .grand-row')].map(svg => {
      const lines = [...svg.querySelectorAll('.staff-lines line')].map(l => +l.getAttribute('y1'));
      const top = Math.min(...lines), bottom = Math.max(...lines);
      const bars = [...svg.querySelectorAll(':scope > line.staff-bar')];
      return { brace: svg.querySelectorAll('.staff-brace').length, bars: bars.length, through: bars.every(l => +l.getAttribute('y1') === top && +l.getAttribute('y2') === bottom), staves: lines.length };
    }));
    ok(grand.every(g => g.brace === 1 && g.staves === 10 && g.through && g.bars >= 5), `大譜表：大括弧・小節線が 2つの 五線を つらぬく ${JSON.stringify(grand)}`);
    // たての せん：はじめの 2小節で よこに うごく
    const headAt = () => page.evaluate(() => { const on = document.querySelector('#keysCards .lh-playhead.on'); const m = on && /translate\(([\d.]+)/.exec(on.getAttribute('transform') || ''); return m ? +m[1] : null; });
    const h1 = await headAt();
    await page.waitForTimeout(600);
    const h2 = await headAt();
    ok(h1 !== null && h2 !== null && h2 > h1, `たての せんが よこに うごく ${h1} → ${h2}`);
    await page.waitForFunction(() => keysLesson.run.accepting, null, { timeout: 15000 });
    // 左手の 1音め → つぎの 左手の 音までの メロディが 鳴る（まって くれる 右手）
    await page.evaluate(() => { window.notes = []; });
    const first = await page.evaluate(() => { const p = keysLesson.run.problem; const mel = keysLeftMelody(keysLesson.run.song).filter(n => n.t >= p.times[0] && n.t < p.times[1]).map(n => n.m); return { m: p.notes[0], mel, wait: (p.times[1] - p.times[0]) * keysBeat() }; });
    await pressKey(page, first.m); await page.waitForTimeout(first.wait * 1000 + 300);
    const played = await page.evaluate(() => window.notes);
    ok(first.mel.every(m => played.includes(m)), `左手を ひくと つぎの 左手の 音までの メロディ（${first.mel.join(',')}）→ 鳴った ${played.join(',')}`);
    await page.waitForTimeout(800);
    const waited = await page.evaluate(() => window.notes.length);
    const stopAt = await headAt();
    await page.waitForTimeout(800);
    ok(await page.evaluate(() => window.notes.length) === waited, 'つぎの 左手を ひくまで 右手は まつ');
    ok(stopAt !== null && await headAt() === stopAt, `たての せんも つぎの 左手の 音で まつ ${stopAt}`);
    // さいごまで
    for (let guard = 0; guard < 100; guard++) {
      const st = await page.evaluate(() => { const r = keysLesson.run; return { acc: r.accepting, m: r.problem.notes[r.pos], done: r.pos >= r.problem.notes.length }; });
      if (st.done) break;
      if (!st.acc) { await page.waitForTimeout(80); continue; }
      await pressKey(page, st.m); await page.waitForTimeout(60);
    }
    await page.waitForSelector('#keysAnswers .keys-perform-button.melody', { timeout: 10000 });
    const done = await page.evaluate(() => ({ msg: document.getElementById('keysMessage').textContent, buttons: [...document.querySelectorAll('#keysAnswers button')].map(b => b.textContent).join(',') }));
    ok(done.msg.includes('えんそう おわり') && done.buttons === '左手つきで きく,メロディだけ,この 曲を もういちど,べつの 曲,えんそうを おわる', `ひきおわったら ききくらべ ${JSON.stringify(done)}`);
    await page.waitForTimeout(900);
    ok(await page.evaluate(() => !!keysLesson.playback && keysLesson.playback.left === true), 'すぐに 左手つきで ながれる');
    ok(await page.evaluate(() => document.querySelectorAll('#keysCards .lh-playhead.on').length === 1), 'きいている あいだも たての せんが うごく');
    await page.click('#keysAnswers .melody'); await page.waitForTimeout(200);
    ok(await page.evaluate(() => !!keysLesson.playback && keysLesson.playback.left === false), '「メロディだけ」で 右手だけを きく');
    // この 曲を もういちど → はじめの 2小節から
    await page.click('#keysAnswers .again'); await page.waitForTimeout(200);
    ok(await page.evaluate(() => keysLesson.playback === null && keysLesson.run.pos === 0 && !keysLesson.run.accepting && document.getElementById('keysMessage').textContent.includes('メロディだけ')), 'この 曲を もういちど：はじめの 2小節（メロディだけ）から');
    await page.evaluate(() => keysStopLevel());
    ok(await page.evaluate(() => document.querySelectorAll('.lh-playhead.on').length === 0), 'やめたら たての せんも きえる');
    ok(errors().length === 0, `エラーなし ${errors().join(' / ')}`);
    await page.close();
  }

  await browser.close();
  console.log(failures === 0 ? 'ALL PASSED' : `${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})();
