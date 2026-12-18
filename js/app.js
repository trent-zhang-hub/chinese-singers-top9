/**
 * Main Application Controller — 华语歌手 · 我最喜欢的九位歌手 (Apple Minimalist Edition)
 * Personal Singer Preference Ranking across 120 Mainland, HK & Taiwan Male & Female Artists.
 */
(function () {
  'use strict';

  const STORAGE_STATE_KEY = 'chinese-singers-top9-pref-v2';
  const STORAGE_CUSTOM_KEY = 'chinese-singers-top9-custom-v2';
  const MAX_CUSTOM_SINGERS = 20;
  const PICK_COMMIT_DELAY = 360;

  const $ = (id) => document.getElementById(id);

  const screens = {
    home: $('screen-home'),
    game: $('screen-game'),
    result: $('screen-result'),
    card: $('screen-card'),
  };

  let builtinSingers = [];
  let customSingers = [];
  let engine = null;

  let uiMode = 'quick';
  let uiFilters = { gender: 'all', region: 'all' };
  let posterTheme = 'silver'; // 'silver' | 'space' | 'titanium'
  let currentRound = null;
  let selectedIds = [];
  let isTransitioning = false;
  let pendingUploadDataUrl = null;
  let cachedPosterBlob = null;
  let posterDirty = true;
  let toastTimer = null;

  /* ---------- Toast Notification ---------- */
  function showToast(msg, duration = 2200) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('is-visible');
    }, duration);
  }

  /* ---------- Screen Switching ---------- */
  function showScreen(name) {
    Object.keys(screens).forEach((key) => {
      screens[key].hidden = key !== name;
    });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  /* ---------- Topic Title Helpers ---------- */
  function getTopicPrefix(gender) {
    if (gender === 'female') return '华语女歌手';
    if (gender === 'male') return '华语男歌手';
    return '华语歌手';
  }

  function getFullTopicTitle(filters) {
    const g = (filters && filters.gender) || 'all';
    const r = (filters && filters.region) || 'all';
    const regPrefix = r === 'all' ? '华语' : (r === '港台' ? '港台' : `中国${r}`);
    const genderNoun = g === 'female' ? '女歌手' : (g === 'male' ? '男歌手' : '歌手');
    return `${regPrefix}${genderNoun} · 我最喜欢的九位歌手`;
  }

  /* ---------- Catalog & Custom Singers Persistence ---------- */
  function loadCustomSingers() {
    try {
      const raw = localStorage.getItem(STORAGE_CUSTOM_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_e) {
      return [];
    }
  }

  function saveCustomSingers() {
    try {
      localStorage.setItem(STORAGE_CUSTOM_KEY, JSON.stringify(customSingers));
    } catch (_e) {
      showToast('本地存储空间不足，请先移除部分导入歌手');
    }
  }

  function rebuildCatalog() {
    const combined = customSingers.concat(builtinSingers);
    if (!engine) {
      engine = new window.NineFacesEngine.Engine(combined);
    } else {
      engine.setCatalog(combined);
    }
    updateCustomCountBadge();
    updateHomeSummary();
  }

  function updateCustomCountBadge() {
    const badge = $('custom-count-badge');
    if (!badge) return;
    if (customSingers.length > 0) {
      badge.hidden = false;
      badge.textContent = String(customSingers.length);
    } else {
      badge.hidden = true;
    }
    const navRosterBtn = $('btn-open-roster');
    if (navRosterBtn) {
      navRosterBtn.textContent = `歌手名录 (${builtinSingers.length + customSingers.length})`;
    }
  }

  /* ---------- Image Preloading ---------- */
  const preloadedSet = new Set();
  function preloadImages(urls) {
    (urls || []).forEach((u) => {
      if (!u || preloadedSet.has(u)) return;
      preloadedSet.add(u);
      const img = new Image();
      img.decoding = 'async';
      img.src = u;
    });
  }

  /* ---------- Home Screen Filter & Mode Updates ---------- */
  function updateHomeSummary() {
    if (!engine) return;

    const prefix =
      uiFilters.region === 'all'
        ? getTopicPrefix(uiFilters.gender)
        : `${uiFilters.region === '港台' ? '港台' : uiFilters.region}${
            uiFilters.gender === 'female' ? '女歌手' : uiFilters.gender === 'male' ? '男歌手' : '歌手'
          }`;
    $('home-topic-prefix').textContent = `${prefix}。`;

    const allInRegion = engine.filterCatalog({ gender: 'all', region: uiFilters.region });
    const femInRegion = engine.filterCatalog({ gender: 'female', region: uiFilters.region });
    const maleInRegion = engine.filterCatalog({ gender: 'male', region: uiFilters.region });

    document.querySelectorAll('#filter-gender .seg-btn').forEach((btn) => {
      const g = btn.dataset.gender;
      btn.classList.toggle('is-active', g === uiFilters.gender);
      const sm = btn.querySelector('small');
      if (sm) {
        sm.textContent =
          g === 'female' ? femInRegion.length : g === 'male' ? maleInRegion.length : allInRegion.length;
      }
    });

    document.querySelectorAll('#filter-region .seg-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.region === uiFilters.region);
    });

    const filtered = engine.filterCatalog(uiFilters);
    const totalLen = filtered.length;
    const quickLen = window.NineFacesEngine.computeQuickMax(totalLen);
    const quickRounds = window.NineFacesEngine.estimateRoundsForCount(quickLen);
    const fullRounds = window.NineFacesEngine.estimateRoundsForCount(totalLen);

    $('mode-quick-desc').textContent =
      quickLen < totalLen
        ? `随机 ${quickLen} 位 · 约 ${quickRounds} 轮`
        : `精选 ${quickLen} 位 · 约 ${quickRounds} 轮`;
    $('mode-full-desc').textContent = `${totalLen} 位全上 · 约 ${fullRounds} 轮`;

    $('mode-quick').classList.toggle('is-active', uiMode === 'quick');
    $('mode-full').classList.toggle('is-active', uiMode === 'full');

    const regBreakdown = ['内地', '香港', '台湾']
      .map((r) => `${r} ${filtered.filter((m) => m.region === r).length}`)
      .join(' · ');
    $('home-meta').textContent = `当前题库 ${totalLen} 位歌手（${regBreakdown}）`;
    $('btn-start').disabled = totalLen < 4;

    checkResumeButton();
  }

  /* ---------- Save / Resume ---------- */
  function saveProgress() {
    if (!engine) return;
    const serialized = engine.serialize();
    try {
      if (serialized) {
        localStorage.setItem(STORAGE_STATE_KEY, serialized);
      } else {
        localStorage.removeItem(STORAGE_STATE_KEY);
      }
    } catch (_e) {
      // ignore quota limits
    }
  }

  function clearSavedProgress() {
    try {
      localStorage.removeItem(STORAGE_STATE_KEY);
    } catch (_e) {
      // ignore
    }
    checkResumeButton();
  }

  function checkResumeButton() {
    const btn = $('btn-resume');
    if (!btn) return;
    try {
      const raw = localStorage.getItem(STORAGE_STATE_KEY);
      if (!raw) {
        btn.hidden = true;
        return;
      }
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.state || parsed.state.phase === 'finished') {
        btn.hidden = true;
        return;
      }
      const rNum = (parsed.state.roundIndex || 0) + 1;
      const phaseNames = { prelim: '海选', revival: '复活赛', semi: '复选', final: '决选', duel: '加赛对决' };
      const pLabel = phaseNames[parsed.state.phase] || '进行中';
      btn.textContent = `继续上次进度（第 ${rNum} 轮 · ${pLabel}）`;
      btn.hidden = false;
    } catch (_e) {
      btn.hidden = true;
    }
  }

  /* ---------- Start & Render Gameplay ---------- */
  function startNewSession() {
    clearSavedProgress();
    selectedIds = [];
    isTransitioning = false;
    try {
      currentRound = engine.startNewGame({
        mode: uiMode,
        gender: uiFilters.gender,
        region: uiFilters.region,
      });
      saveProgress();
      showScreen('game');
      renderGameRound();
    } catch (err) {
      showToast(err.message || '无法开启评选');
    }
  }

  function resumeSession() {
    const raw = localStorage.getItem(STORAGE_STATE_KEY);
    if (!raw || !engine.restore(raw)) {
      clearSavedProgress();
      showToast('存档已过期，请开启新评选');
      return;
    }
    uiMode = engine.state.mode || 'quick';
    uiFilters = Object.assign({ gender: 'all', region: 'all' }, engine.state.filters || {});
    selectedIds = [];
    isTransitioning = false;
    currentRound = engine.getCurrentRound();
    showScreen('game');
    renderGameRound();
  }

  function getPhaseCopy(round) {
    const len = round.members.length;
    const k = round.picksNeeded;

    if (round.phase === 'duel') {
      if (round.duelKind === 'boundary') {
        return {
          badge: `第 ${round.duelNumber} 场加赛`,
          hot: true,
          roundText: 'Top 9 卡位加赛',
          title: '这两位歌手，你更希望谁进入你的 Top 9？',
          sub: '喜好积分并列第 9 名边界，这一票决定最终入围席位',
        };
      }
      return {
        badge: '终极决选',
        hot: true,
        roundText: '榜首二选一',
        title: '终极一票：谁是你心目中的第一名？',
        sub: '两位挚爱歌手巅峰相遇，选出你最偏爱的个人榜首',
      };
    }

    const roundStr = `第 ${String(round.roundNumber).padStart(2, '0')} / ${String(round.totalRounds).padStart(2, '0')} 轮`;
    if (round.phase === 'prelim') {
      return {
        badge: '海选',
        hot: false,
        roundText: roundStr,
        title: `这 ${len} 位歌手里，选出你最喜欢的 ${k} 位`,
        sub: '只偏爱 1 位也可点右下角进下一组，未选歌手后面还有复活赛机会',
      };
    }
    if (round.phase === 'revival') {
      return {
        badge: '复活赛',
        hot: false,
        roundText: roundStr,
        title: `复活赛：这 ${len} 位歌手里，捞回 ${k} 位遗珠`,
        sub: '海选擦肩而过的歌手重新登场，有没有哪位的作品让你舍不得放下？',
      };
    }
    if (round.phase === 'semi') {
      return {
        badge: '复选',
        hot: false,
        roundText: roundStr,
        title: `复选进阶：这 ${len} 位里，留下你更偏爱的 ${k} 位`,
        sub: '全是你亲手选出的心仪歌手，个人听歌偏好的取舍正式开始',
      };
    }
    return {
      badge: '决选',
      hot: false,
      roundText: roundStr,
      title: `决选冲刺：这 ${len} 位歌手里，只能留 ${k} 位`,
      sub: '锁定你的个人喜好 Top 9 席位，交给你的常听歌单决定',
    };
  }

  function mountCardPhoto(container, member) {
    const wrap = document.createElement('div');
    wrap.className = 'member-photo';

    const shimmer = document.createElement('div');
    shimmer.className = 'shimmer';
    wrap.appendChild(shimmer);

    const img = document.createElement('img');
    img.alt = `${member.name} · ${member.region || ''}`;
    img.decoding = 'async';
    img.style.opacity = '0';
    img.style.objectPosition = member.focus || '50% 38%';

    img.onload = () => {
      shimmer.remove();
      img.style.opacity = '1';
    };
    img.onerror = () => {
      shimmer.remove();
      wrap.innerHTML = `<div class="no-photo-box"><span>♪</span><span>${member.name}</span></div>`;
      if (engine) engine.exclude(member.id);
    };

    wrap.appendChild(img);
    img.src = member.image;
    container.appendChild(wrap);
  }

  function renderGameRound() {
    currentRound = engine.getCurrentRound();
    if (!currentRound) return;

    if (currentRound.finished) {
      clearSavedProgress();
      renderResultScreen();
      showScreen('result');
      return;
    }

    selectedIds = [];
    isTransitioning = false;

    const copy = getPhaseCopy(currentRound);
    $('round-label').textContent = copy.roundText;
    const phaseEl = $('phase-label');
    phaseEl.textContent = copy.badge;
    phaseEl.classList.toggle('progress-phase--hot', copy.hot);

    $('btn-undo').disabled = !engine.canUndo();

    const pct =
      currentRound.phase === 'duel'
        ? 100
        : Math.max(3, Math.min(98, Math.round(((currentRound.roundNumber - 1) / currentRound.totalRounds) * 100)));
    $('progress-bar').style.width = `${pct}%`;

    $('question-text').textContent = copy.title;
    $('question-sub').textContent = copy.sub;

    const grid = $('card-grid');
    grid.innerHTML = '';
    const members = currentRound.members;
    grid.setAttribute('data-count', String(members.length));

    members.forEach((m, idx) => {
      if (members.length === 2 && idx === 1) {
        const vs = document.createElement('div');
        vs.className = 'vs-badge';
        vs.textContent = 'VS';
        grid.appendChild(vs);
      }

      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'singer-card';
      card.dataset.id = m.id;
      card.style.animationDelay = `${idx * 24}ms`;

      mountCardPhoto(card, m);

      const keyHint = document.createElement('span');
      keyHint.className = 'card-key-hint';
      keyHint.textContent = String(idx + 1);
      card.appendChild(keyHint);

      const check = document.createElement('span');
      check.className = 'card-check';
      check.textContent = '✓';
      card.appendChild(check);

      const info = document.createElement('div');
      info.className = 'member-info';
      const subText = m.rep ? `${m.region} · 《${m.rep}》` : `${m.region}`;
      info.innerHTML = `<span class="member-name">${m.name}</span><span class="member-sub">${subText}</span>`;
      card.appendChild(info);

      card.addEventListener('click', () => toggleCardPick(m.id));
      grid.appendChild(card);
    });

    updateFooterStatus();
    preloadImages(engine.peekNextBatchImages(12));
  }

  function updateFooterStatus() {
    if (!currentRound || currentRound.finished) return;
    const footNote = $('foot-note');
    const skipBtn = $('btn-skip');

    if (currentRound.phase === 'duel') {
      footNote.textContent =
        currentRound.duelKind === 'boundary' ? '胜者锁定个人 Top 9 席位' : '胜者成为你的个人喜好第一名';
      skipBtn.hidden = true;
      return;
    }

    skipBtn.hidden = false;
    const selCount = selectedIds.length;
    const need = currentRound.picksNeeded;

    if (selCount >= need) {
      footNote.textContent = `已选 ${selCount} / ${need} · 正在进入下一组…`;
    } else {
      const totalPicked = currentRound.pickedTotalCount || 0;
      const tail = totalPicked > 0 ? `（已入围 ${totalPicked} 位）` : '· 点满自动进入下一组';
      footNote.textContent = `已选 ${selCount} / ${need} ${tail}`;
    }

    if (selCount === 0) {
      skipBtn.textContent = '这组无特别偏爱，跳过';
      skipBtn.classList.remove('has-partial');
    } else {
      skipBtn.textContent = `就选这 ${selCount} 位，下一组 →`;
      skipBtn.classList.add('has-partial');
    }
  }

  function toggleCardPick(memberId) {
    if (isTransitioning || !currentRound || currentRound.finished) return;

    const idx = selectedIds.indexOf(memberId);
    if (idx >= 0) {
      selectedIds.splice(idx, 1);
    } else {
      if (selectedIds.length >= currentRound.picksNeeded) return;
      selectedIds.push(memberId);
    }

    const cards = document.querySelectorAll('#card-grid .singer-card');
    cards.forEach((c) => {
      c.classList.toggle('is-picked', selectedIds.includes(c.dataset.id));
    });
    updateFooterStatus();

    if (selectedIds.length === currentRound.picksNeeded) {
      isTransitioning = true;
      setTimeout(() => {
        cards.forEach((c) => {
          if (!selectedIds.includes(c.dataset.id)) {
            c.classList.add('is-dim');
          }
        });
      }, 100);

      setTimeout(() => {
        engine.commitPicks(selectedIds.slice());
        saveProgress();
        renderGameRound();
      }, PICK_COMMIT_DELAY);
    }
  }

  function handleSkipOrPartialCommit() {
    if (isTransitioning || !currentRound || currentRound.finished) return;
    if (!currentRound.allowSkip) return;
    isTransitioning = true;
    engine.commitPicks(selectedIds.slice());
    saveProgress();
    renderGameRound();
  }

  function handleUndo() {
    if (isTransitioning || !engine || !engine.canUndo()) return;
    currentRound = engine.undo();
    saveProgress();
    showScreen('game');
    renderGameRound();
    showToast('已撤回上一轮选择');
  }

  /* ---------- Result Screen ---------- */
  function renderResultScreen(skipGridEntrance = false) {
    const topMembers = engine.getFinalTopMembers();
    const seenCount = engine.seenCount();
    const activeFilters = (engine.state && engine.state.filters) || uiFilters;
    const topicTitle = getFullTopicTitle(activeFilters);
    const year = new Date().getFullYear();

    $('result-eyebrow').textContent = `PERSONAL TOP ${topMembers.length} · ${year}`;
    $('result-topic-title').textContent = topicTitle;
    $('btn-undo-result').hidden = !engine.canUndo();

    const grid = $('nine-grid');
    const emptyEl = $('empty-result');
    const posterBtn = $('btn-open-poster');
    grid.innerHTML = '';

    if (topMembers.length === 0) {
      grid.hidden = true;
      emptyEl.hidden = false;
      posterBtn.disabled = true;
    } else {
      grid.hidden = false;
      emptyEl.hidden = true;
      posterBtn.disabled = false;
      const cols = Math.min(3, Math.max(1, topMembers.length));
      grid.setAttribute('data-cols', String(cols));

      topMembers.forEach((m, idx) => {
        const cell = document.createElement('div');
        cell.className = `nine-cell${idx === 0 ? ' is-first' : ''}`;
        if (!skipGridEntrance) {
          cell.style.animation = `cardIn 0.34s cubic-bezier(0.25,0.8,0.25,1) ${idx * 30}ms backwards`;
        }

        const rankStr = String(idx + 1).padStart(2, '0');
        const optionsHtml = topMembers
          .map(
            (_, optIdx) =>
              `<option value="${optIdx}"${optIdx === idx ? ' selected' : ''}>第 ${optIdx + 1} 名</option>`
          )
          .join('');

        const metaLabel = m.rep ? `${m.region} · 《${m.rep}》` : m.region || '华语';

        cell.innerHTML = `
          <div class="nine-cell__photo">
            <img src="${m.image}" alt="${m.name}" style="object-position:${m.focus || '50% 38%'}" />
            <span class="rank-badge${idx === 0 ? ' is-first' : ''}">${rankStr}</span>
          </div>
          <div class="nine-cell__body">
            <span class="nine-cell__name">${m.name}</span>
            <span class="nine-cell__meta">${metaLabel}</span>
            <select class="rank-select" aria-label="调整 ${m.name} 的喜好排名">${optionsHtml}</select>
          </div>
        `;

        const sel = cell.querySelector('.rank-select');
        sel.addEventListener('change', (ev) => {
          const targetIdx = Number(ev.target.value);
          engine.reorderFinalRank(idx, targetIdx);
          posterDirty = true;
          renderResultScreen(true);
          showToast(`已将 ${m.name} 调整至第 ${targetIdx + 1} 名`);
        });

        grid.appendChild(cell);
      });
    }

    const analysis = window.SingerAnalysis.analyzeTopSingers(topMembers, {
      seenCount,
      genderFilter: activeFilters.gender,
      regionFilter: activeFilters.region,
    });

    $('summary-headline').textContent = analysis.headline;
    const linesWrap = $('summary-lines');
    linesWrap.innerHTML = '';
    analysis.lines.forEach((line) => {
      const p = document.createElement('p');
      p.textContent = line;
      linesWrap.appendChild(p);
    });

    const pillsWrap = $('summary-pills');
    pillsWrap.innerHTML = '';
    analysis.tagPills.forEach((t) => {
      const sp = document.createElement('span');
      sp.className = 'tag-pill';
      sp.textContent = t;
      pillsWrap.appendChild(sp);
    });
    analysis.regionPills.forEach((r) => {
      const sp = document.createElement('span');
      sp.className = 'region-pill';
      sp.textContent = r;
      pillsWrap.appendChild(sp);
    });

    $('summary-foot').textContent = `本轮共对比 ${seenCount} 位华语歌手 · 基于你最终选出的 ${topMembers.length} 位歌手生成个人听歌画像`;
    posterDirty = true;
  }

  /* ---------- Share Card / Poster Screen ---------- */
  function openPosterScreen() {
    const topMembers = engine.getFinalTopMembers();
    if (!topMembers.length) return;

    renderPosterPreviewDOM();
    showScreen('card');
    preparePosterBlobAsync();
  }

  function renderPosterPreviewDOM() {
    const topMembers = engine.getFinalTopMembers();
    const activeFilters = (engine.state && engine.state.filters) || uiFilters;
    const topicTitle = getFullTopicTitle(activeFilters);
    const analysis = window.SingerAnalysis.analyzeTopSingers(topMembers, {
      seenCount: engine.seenCount(),
      genderFilter: activeFilters.gender,
      regionFilter: activeFilters.region,
    });
    const year = new Date().getFullYear();

    const shareCard = $('share-card');
    shareCard.setAttribute('data-theme', posterTheme);
    $('share-kicker').textContent = `PERSONAL TOP ${topMembers.length} · ${year}`;
    $('share-title').textContent = topicTitle;

    const tagsEl = $('share-tags');
    tagsEl.innerHTML = '';
    analysis.tagPills.slice(0, 3).forEach((t) => {
      const sp = document.createElement('span');
      sp.className = 'share-card__tag';
      sp.textContent = t;
      tagsEl.appendChild(sp);
    });

    const sGrid = $('share-grid');
    sGrid.innerHTML = '';
    topMembers.forEach((m, idx) => {
      const cell = document.createElement('div');
      cell.className = 'share-cell';
      const sub = m.rep ? `${m.region} · ${m.rep}` : m.region || '华语';
      cell.innerHTML = `
        <div class="share-cell__photo">
          <img src="${m.image}" alt="${m.name}" style="object-position:${m.focus || '50% 38%'}" />
          <span class="share-cell__badge${idx === 0 ? ' is-first' : ''}">${String(idx + 1).padStart(2, '0')}</span>
        </div>
        <div class="share-cell__meta">
          <span class="share-cell__name">${m.name}</span>
          <span class="share-cell__sub">${sub}</span>
        </div>
      `;
      sGrid.appendChild(cell);
    });

    const sig = ($('poster-sig-input').value || '').trim();
    $('share-sig-preview').textContent = sig ? `歌单偏好：${sig}` : '华语歌手个人喜好榜';

    $('caption-text').textContent = window.SingerShare.buildShareCaption(
      topMembers,
      topicTitle,
      analysis
    );
  }

  async function preparePosterBlobAsync() {
    const topMembers = engine.getFinalTopMembers();
    if (!topMembers.length) return null;
    const activeFilters = (engine.state && engine.state.filters) || uiFilters;
    const topicTitle = getFullTopicTitle(activeFilters);
    const analysis = window.SingerAnalysis.analyzeTopSingers(topMembers, {
      seenCount: engine.seenCount(),
      genderFilter: activeFilters.gender,
      regionFilter: activeFilters.region,
    });
    const sig = ($('poster-sig-input').value || '').trim();

    cachedPosterBlob = await window.SingerShare.renderPosterBlob({
      members: topMembers,
      theme: posterTheme,
      titleText: topicTitle,
      tagPills: analysis.tagPills,
      headline: analysis.headline,
      signature: sig,
    });
    posterDirty = false;
    return cachedPosterBlob;
  }

  async function handleSavePoster() {
    const btn = $('btn-save-poster');
    const hint = $('save-hint');
    btn.disabled = true;
    btn.textContent = '正在渲染 1080P 高清海报…';
    try {
      const blob = posterDirty || !cachedPosterBlob ? await preparePosterBlobAsync() : cachedPosterBlob;
      await window.SingerShare.downloadPosterBlob(blob, `华语歌手喜好Top9-${posterTheme}.png`);
      hint.textContent = '已保存至下载文件夹 / 相册，可前往社交平台直接分享';
      showToast('1080P 高清海报已保存');
    } catch (err) {
      hint.textContent = '如遇浏览器限制，可直接长按或截图上方卡片保存';
      showToast(err.message || '导出受限，可直接截图保存');
    } finally {
      btn.disabled = false;
      btn.textContent = '保存 1080P 高清海报';
    }
  }

  /* ---------- Custom Singer Import & Management ---------- */
  async function resizeUploadedPhoto(file) {
    if (!file || !/^image\/(jpeg|png|webp|avif)$/i.test(file.type)) {
      throw new Error('请选择 JPG、PNG 或 WebP 格式图片');
    }
    if (file.size > 20 * 1024 * 1024) {
      throw new Error('图片不能超过 20MB');
    }
    const objUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => reject(new Error('无法读取该图片，请更换文件重试'));
        im.src = objUrl;
      });

      const targetW = 480;
      const targetH = 600;
      const targetAspect = targetW / targetH;
      const W = img.naturalWidth;
      const H = img.naturalHeight;
      let cw = W;
      let ch = H;
      if (W / H > targetAspect) {
        cw = Math.round(H * targetAspect);
      } else {
        ch = Math.round(W / targetAspect);
      }
      const sx = Math.floor((W - cw) * 0.5);
      const sy = Math.floor((H - ch) * 0.2);

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, sx, sy, cw, ch, 0, 0, targetW, targetH);
      return canvas.toDataURL('image/jpeg', 0.84);
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  }

  function renderCustomSingerList() {
    const box = $('custom-singer-list');
    if (!box) return;
    if (!customSingers.length) {
      box.innerHTML = `<div style="font-size:12px;color:var(--muted);text-align:center;">暂未添加自定义歌手（最多可添加 ${MAX_CUSTOM_SINGERS} 位，添加后自动纳入评选池）</div>`;
      return;
    }

    box.innerHTML = `<div style="font-size:12px;font-weight:600;color:var(--ink-2);margin-bottom:4px;">已添加 ${customSingers.length} / ${MAX_CUSTOM_SINGERS} 位自定义歌手</div>`;
    customSingers.forEach((s) => {
      const row = document.createElement('div');
      row.className = 'custom-item';
      row.innerHTML = `
        <div class="custom-item__left">
          <img src="${s.image}" alt="${s.name}" />
          <div>
            <strong>${s.name}</strong>
            <div style="font-size:11px;color:var(--muted);">${s.region} · ${s.gender === 'female' ? '女歌手' : '男歌手'}${s.rep ? ' · 《' + s.rep + '》' : ''}</div>
          </div>
        </div>
        <button type="button" class="del-mini-btn">移除</button>
      `;
      row.querySelector('.del-mini-btn').addEventListener('click', () => {
        customSingers = customSingers.filter((item) => item.id !== s.id);
        saveCustomSingers();
        rebuildCatalog();
        renderCustomSingerList();
        showToast(`已移除 ${s.name}`);
      });
      box.appendChild(row);
    });
  }

  /* ---------- 120-Singer Illustrated Roster Browser ---------- */
  let rosterFilter = 'all';
  function renderRosterModal() {
    const query = ($('roster-search').value || '').trim().toLowerCase();
    const all = customSingers.concat(builtinSingers);
    const matches = all.filter((m) => {
      if (rosterFilter === 'female' && m.gender !== 'female') return false;
      if (rosterFilter === 'male' && m.gender !== 'male') return false;
      if (['内地', '香港', '台湾'].includes(rosterFilter) && m.region !== rosterFilter) return false;
      if (query) {
        const hay = `${m.name} ${m.name_en || ''} ${m.rep || ''} ${m.region || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    $('roster-modal-title').textContent = `收录歌手名录（${matches.length} 位）`;
    const grid = $('roster-grid');
    grid.innerHTML = '';
    matches.forEach((m) => {
      const item = document.createElement('div');
      item.className = 'roster-item';
      item.innerHTML = `
        <img src="${m.image}" alt="${m.name}" loading="lazy" style="object-position:${m.focus || '50% 38%'}" />
        <strong>${m.name}</strong>
        <span>${m.region}${m.rep ? ' · 《' + m.rep + '》' : ''}</span>
      `;
      grid.appendChild(item);
    });
  }

  /* ---------- Event Listeners & Keyboard Shortcuts ---------- */
  function bindEvents() {
    $('btn-nav-home').addEventListener('click', () => {
      if (!screens.game.hidden) {
        saveProgress();
        checkResumeButton();
      }
      showScreen('home');
    });

    $('btn-open-guide').addEventListener('click', () => {
      $('modal-guide').hidden = false;
    });
    $('btn-close-guide').addEventListener('click', () => {
      $('modal-guide').hidden = true;
    });

    const openRoster = () => {
      renderRosterModal();
      $('modal-roster').hidden = false;
    };
    $('btn-open-roster').addEventListener('click', openRoster);
    $('btn-home-roster').addEventListener('click', openRoster);
    $('btn-close-roster').addEventListener('click', () => {
      $('modal-roster').hidden = true;
    });
    $('roster-search').addEventListener('input', renderRosterModal);
    document.querySelectorAll('#roster-filter-tabs .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        rosterFilter = btn.dataset.rf;
        document.querySelectorAll('#roster-filter-tabs .seg-btn').forEach((b) => {
          b.classList.toggle('is-active', b === btn);
        });
        renderRosterModal();
      });
    });

    $('btn-open-import').addEventListener('click', () => {
      renderCustomSingerList();
      $('modal-import').hidden = false;
    });
    $('btn-close-import').addEventListener('click', () => {
      $('modal-import').hidden = true;
    });

    $('inp-singer-photo').addEventListener('change', async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      try {
        pendingUploadDataUrl = await resizeUploadedPhoto(file);
        const prev = $('import-photo-preview');
        prev.src = pendingUploadDataUrl;
        prev.hidden = false;
        $('import-photo-hint').textContent = '图片已就绪（点击可更换）';
      } catch (err) {
        pendingUploadDataUrl = null;
        showToast(err.message || '图片处理失败');
      }
    });

    $('form-import').addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (customSingers.length >= MAX_CUSTOM_SINGERS) {
        showToast(`最多可添加 ${MAX_CUSTOM_SINGERS} 位自定义歌手`);
        return;
      }
      const name = ($('inp-singer-name').value || '').trim();
      if (!name) {
        showToast('请填写歌手姓名');
        return;
      }
      if (!pendingUploadDataUrl) {
        showToast('请先选择一张歌手照片');
        return;
      }
      const newSinger = {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        name_en: '',
        gender: $('inp-singer-gender').value || 'female',
        region: $('inp-singer-region').value || '内地',
        group: $('inp-singer-region').value || '内地',
        era: '自定义臻选',
        rep: ($('inp-singer-rep').value || '').trim() || '私藏作品',
        image: pendingUploadDataUrl,
        focus: '50% 35%',
        tags: [$('inp-singer-tag').value || '全能唱作人'],
        isCustom: true,
      };
      customSingers.unshift(newSinger);
      saveCustomSingers();
      rebuildCatalog();
      renderCustomSingerList();

      $('inp-singer-name').value = '';
      $('inp-singer-rep').value = '';
      $('inp-singer-photo').value = '';
      pendingUploadDataUrl = null;
      $('import-photo-preview').hidden = true;
      $('import-photo-hint').textContent = '选择 JPG / PNG / WebP 图片（≤20MB）';
      showToast(`已将「${newSinger.name}」添加至评选库`);
    });

    ['modal-import', 'modal-roster', 'modal-guide'].forEach((mid) => {
      $(mid).addEventListener('click', (ev) => {
        if (ev.target === $(mid)) $(mid).hidden = true;
      });
    });

    document.querySelectorAll('#filter-gender .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiFilters.gender = btn.dataset.gender;
        updateHomeSummary();
      });
    });

    document.querySelectorAll('#filter-region .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiFilters.region = btn.dataset.region;
        updateHomeSummary();
      });
    });

    $('mode-quick').addEventListener('click', () => {
      uiMode = 'quick';
      updateHomeSummary();
    });
    $('mode-full').addEventListener('click', () => {
      uiMode = 'full';
      updateHomeSummary();
    });

    $('btn-start').addEventListener('click', startNewSession);
    $('btn-resume').addEventListener('click', resumeSession);

    $('btn-quit').addEventListener('click', () => {
      saveProgress();
      checkResumeButton();
      showScreen('home');
      showToast('评选进度已自动保存');
    });
    $('btn-undo').addEventListener('click', handleUndo);
    $('btn-skip').addEventListener('click', handleSkipOrPartialCommit);

    $('btn-open-poster').addEventListener('click', openPosterScreen);
    $('btn-again').addEventListener('click', startNewSession);
    $('btn-restart').addEventListener('click', () => {
      clearSavedProgress();
      showScreen('home');
    });
    $('btn-undo-result').addEventListener('click', handleUndo);

    document.querySelectorAll('#poster-theme-btns .theme-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        posterTheme = chip.dataset.theme;
        document.querySelectorAll('#poster-theme-btns .theme-chip').forEach((c) => {
          c.classList.toggle('is-active', c === chip);
        });
        posterDirty = true;
        renderPosterPreviewDOM();
        preparePosterBlobAsync();
      });
    });

    $('poster-sig-input').addEventListener('input', () => {
      posterDirty = true;
      const sig = ($('poster-sig-input').value || '').trim();
      $('share-sig-preview').textContent = sig ? `歌单偏好：${sig}` : '华语歌手个人喜好榜';
    });

    $('btn-copy-caption').addEventListener('click', async () => {
      const text = $('caption-text').textContent || '';
      const ok = await window.SingerShare.copyToClipboard(text);
      showToast(ok ? '分享文案已复制' : '复制失败，请手动选中复制');
    });

    $('btn-save-poster').addEventListener('click', handleSavePoster);
    $('btn-close-poster').addEventListener('click', () => {
      showScreen('result');
    });

    window.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        ['modal-import', 'modal-roster', 'modal-guide'].forEach((mid) => {
          if (!$(mid).hidden) $(mid).hidden = true;
        });
        return;
      }

      if (screens.game.hidden) return;
      if (ev.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(ev.target.tagName)) return;

      if (ev.key >= '1' && ev.key <= '9') {
        const idx = Number(ev.key) - 1;
        if (currentRound && currentRound.members && currentRound.members[idx]) {
          ev.preventDefault();
          toggleCardPick(currentRound.members[idx].id);
        }
      } else if (ev.key === ' ' || ev.key === 'Enter') {
        if (currentRound && currentRound.allowSkip) {
          ev.preventDefault();
          handleSkipOrPartialCommit();
        }
      } else if (ev.key === 'Backspace' || ev.key.toLowerCase() === 'z') {
        if (engine && engine.canUndo()) {
          ev.preventDefault();
          handleUndo();
        }
      }
    });
  }

  /* ---------- Boot ---------- */
  async function boot() {
    customSingers = loadCustomSingers();

    if (Array.isArray(window.CHINESE_SINGERS_DATA) && window.CHINESE_SINGERS_DATA.length) {
      builtinSingers = window.CHINESE_SINGERS_DATA;
    } else {
      try {
        const resp = await fetch('data/singers.json');
        builtinSingers = await resp.json();
      } catch (_e) {
        builtinSingers = [];
      }
    }

    rebuildCatalog();
    bindEvents();
    preloadImages(builtinSingers.slice(0, 15).map((m) => m.image));
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
