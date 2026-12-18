/**
 * 1080x1920 Apple Minimalist HD Share Poster Renderer & Social Copywriting Generator
 * Supports 3 Apple finishes (silver / space / titanium), custom user signature,
 * and taint-free offline file:// canvas export via on-demand base64 fallback.
 */
(function (global) {
  'use strict';

  const THEMES = {
    silver: {
      bg: '#f5f5f7',
      cardBg: '#ffffff',
      ink: '#1d1d1f',
      subInk: '#6e6e73',
      accent: '#0071e3',
      accentText: '#ffffff',
      pillBg: 'rgba(0, 113, 227, 0.09)',
      pillInk: '#0071e3',
      badgeBg: 'rgba(29, 29, 31, 0.78)',
      border: '#e5e5ea',
    },
    space: {
      bg: '#0d0d0f',
      cardBg: '#1c1c1e',
      ink: '#f5f5f7',
      subInk: '#98989d',
      accent: '#2997ff',
      accentText: '#ffffff',
      pillBg: 'rgba(41, 151, 255, 0.16)',
      pillInk: '#2997ff',
      badgeBg: 'rgba(0, 0, 0, 0.74)',
      border: '#2c2c2e',
    },
    titanium: {
      bg: '#efede8',
      cardBg: '#faf9f6',
      ink: '#1d1d1f',
      subInk: '#6e6e73',
      accent: '#1d1d1f',
      accentText: '#ffffff',
      pillBg: 'rgba(29, 29, 31, 0.08)',
      pillInk: '#1d1d1f',
      badgeBg: 'rgba(29, 29, 31, 0.74)',
      border: '#dfddd6',
    },
  };

  let b64ScriptPromise = null;

  function ensureBase64BundleLoaded() {
    if (global.CHINESE_SINGERS_B64) return Promise.resolve(global.CHINESE_SINGERS_B64);
    if (b64ScriptPromise) return b64ScriptPromise;
    b64ScriptPromise = new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = 'js/singers-b64.js';
      script.onload = () => resolve(global.CHINESE_SINGERS_B64 || {});
      script.onerror = () => resolve({});
      document.head.appendChild(script);
    });
    return b64ScriptPromise;
  }

  function loadCanvasImage(member, preferB64) {
    return new Promise((resolve) => {
      const b64Map = global.CHINESE_SINGERS_B64 || {};
      const src =
        (preferB64 && b64Map[member.id]) ||
        (member.image && member.image.startsWith('data:') ? member.image : null) ||
        member.image;

      const img = new Image();
      if (src && /^https?:/i.test(src)) {
        img.crossOrigin = 'anonymous';
      }
      const timer = setTimeout(() => resolve(null), 9000);
      img.onload = () => {
        clearTimeout(timer);
        resolve(img);
      };
      img.onerror = () => {
        clearTimeout(timer);
        if (!preferB64 && b64Map[member.id]) {
          const fallback = new Image();
          fallback.onload = () => resolve(fallback);
          fallback.onerror = () => resolve(null);
          fallback.src = b64Map[member.id];
        } else {
          resolve(null);
        }
      };
      img.src = src;
    });
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function drawCoverImage(ctx, img, x, y, w, h) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return;
    const scale = Math.max(w / iw, h / ih);
    const sw = w / scale;
    const sh = h / scale;
    const sx = (iw - sw) * 0.5;
    const sy = (ih - sh) * 0.36;
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  function truncateText(ctx, text, maxWidth) {
    if (!text) return '';
    if (ctx.measureText(text).width <= maxWidth) return text;
    let out = text;
    while (out.length > 1 && ctx.measureText(out + '…').width > maxWidth) {
      out = out.slice(0, -1);
    }
    return out + '…';
  }

  async function renderPosterBlob(options = {}) {
    const members = options.members || [];
    const themeKey = THEMES[options.theme] ? options.theme : 'silver';
    const theme = THEMES[themeKey];
    const titleText = options.titleText || '华语歌手 · 我最喜欢的九位歌手';
    const tagPills = (options.tagPills || []).slice(0, 3);
    const headline = options.headline || '';
    const signature = (options.signature || '').trim();
    const year = new Date().getFullYear();

    const isFileProtocol = global.location && global.location.protocol === 'file:';
    const useB64 = isFileProtocol || Boolean(options._forceB64);
    if (useB64) {
      await ensureBase64BundleLoaded();
    }

    const images = await Promise.all(members.map((m) => loadCanvasImage(m, useB64)));

    const W = 1080;
    const H = 1920;
    const PAD = 64;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Clean Apple neutral canvas background
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, W, H);

    const fontFamily =
      '-apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

    // Kicker
    ctx.textAlign = 'center';
    ctx.fillStyle = theme.subInk;
    ctx.font = `600 22px ${fontFamily}`;
    ctx.fillText(`PERSONAL TOP ${members.length} ARTISTS  ·  ${year}`, W / 2, 108);

    // Main Title
    ctx.fillStyle = theme.ink;
    ctx.font = `700 48px ${fontFamily}`;
    ctx.fillText(titleText, W / 2, 172);

    // Music Preference Tag Pills Row
    let gridStartY = 230;
    if (tagPills.length > 0) {
      ctx.font = `600 22px ${fontFamily}`;
      const pillGap = 14;
      const pillPadX = 22;
      const pillH = 42;
      const widths = tagPills.map((t) => ctx.measureText(t).width + pillPadX * 2);
      const totalW = widths.reduce((a, b) => a + b, 0) + pillGap * (widths.length - 1);
      let curX = (W - totalW) / 2;
      const pillY = 202;

      tagPills.forEach((t, i) => {
        const pw = widths[i];
        roundRectPath(ctx, curX, pillY, pw, pillH, 21);
        ctx.fillStyle = theme.pillBg;
        ctx.fill();
        ctx.fillStyle = theme.pillInk;
        ctx.textAlign = 'center';
        ctx.fillText(t, curX + pw / 2, pillY + 29);
        curX += pw + pillGap;
      });
      gridStartY = 274;
    }

    // 3x3 Grid Geometry
    const cols = Math.min(3, Math.max(1, members.length));
    const rows = Math.ceil(members.length / cols);
    const gap = 20;
    const availW = W - PAD * 2;
    const cellW = Math.floor((availW - gap * 2) / 3);
    const gridTotalW = cols * cellW + (cols - 1) * gap;
    const startX = Math.floor((W - gridTotalW) / 2);

    const footerSpace = headline ? 185 : 130;
    const availH = H - gridStartY - footerSpace;
    const metaH = 84;
    const maxCellH = Math.floor((availH - (rows - 1) * gap) / Math.max(1, rows));
    const photoH = Math.min(Math.round(cellW * 1.24), maxCellH - metaH);
    const cellH = photoH + metaH;

    members.forEach((m, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const x = startX + c * (cellW + gap);
      const y = gridStartY + r * (cellH + gap);

      // Subtle Apple bento card shadow
      ctx.save();
      ctx.shadowColor = themeKey === 'space' ? 'rgba(0, 0, 0, 0.35)' : 'rgba(0, 0, 0, 0.06)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 5;
      roundRectPath(ctx, x, y, cellW, cellH, 24);
      ctx.fillStyle = theme.cardBg;
      ctx.fill();
      ctx.restore();

      // Photo clip
      ctx.save();
      ctx.beginPath();
      const rad = 24;
      ctx.moveTo(x + rad, y);
      ctx.arcTo(x + cellW, y, x + cellW, y + photoH, rad);
      ctx.lineTo(x + cellW, y + photoH);
      ctx.lineTo(x, y + photoH);
      ctx.arcTo(x, y, x + cellW, y, rad);
      ctx.closePath();
      ctx.clip();

      const img = images[idx];
      if (img) {
        drawCoverImage(ctx, img, x, y, cellW, photoH);
      } else {
        ctx.fillStyle = theme.border;
        ctx.fillRect(x, y, cellW, photoH);
        ctx.fillStyle = theme.subInk;
        ctx.font = `600 32px ${fontFamily}`;
        ctx.textAlign = 'center';
        ctx.fillText(m.name, x + cellW / 2, y + photoH / 2);
      }
      ctx.restore();

      // Rank badge
      const badgeW = 72;
      const badgeH = 40;
      const bx = x + 14;
      const by = y + 14;
      roundRectPath(ctx, bx, by, badgeW, badgeH, 11);
      ctx.fillStyle = idx === 0 ? theme.accent : theme.badgeBg;
      ctx.fill();

      ctx.fillStyle = idx === 0 ? theme.accentText : '#ffffff';
      ctx.font = `700 22px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillText(String(idx + 1).padStart(2, '0'), bx + badgeW / 2, by + 28);

      // Singer Name & Representative Song Subtitle
      ctx.fillStyle = theme.ink;
      ctx.font = `600 28px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillText(truncateText(ctx, m.name, cellW - 20), x + cellW / 2, y + photoH + 38);

      const subLabel = m.rep ? `${m.region || '华语'} · ${m.rep}` : (m.region || m.name_en || '华语歌手');
      ctx.fillStyle = theme.subInk;
      ctx.font = `400 20px ${fontFamily}`;
      ctx.fillText(truncateText(ctx, subLabel, cellW - 20), x + cellW / 2, y + photoH + 66);
    });

    const bottomGridY = gridStartY + rows * cellH + (rows - 1) * gap;

    // Music Taste Profile Banner at bottom
    if (headline) {
      const boxY = Math.min(H - 152, bottomGridY + 26);
      roundRectPath(ctx, PAD, boxY, W - PAD * 2, 60, 16);
      ctx.fillStyle = theme.pillBg;
      ctx.fill();

      ctx.fillStyle = theme.pillInk;
      ctx.font = `600 23px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillText(truncateText(ctx, `听歌画像：${headline}`, W - PAD * 2 - 36), W / 2, boxY + 39);
    }

    // Footer Signature
    ctx.fillStyle = theme.subInk;
    ctx.font = `500 20px ${fontFamily}`;
    if (signature) {
      ctx.textAlign = 'left';
      ctx.fillText(`个人歌单偏好：${signature}`, PAD, H - 44);
      ctx.textAlign = 'right';
      ctx.fillText('华语歌手个人喜好 Top 9', W - PAD, H - 44);
    } else {
      ctx.textAlign = 'center';
      ctx.fillText('华语歌手个人喜好 Top 9 · 听歌品味测试', W / 2, H - 44);
    }

    return new Promise((resolve, reject) => {
      try {
        canvas.toBlob(
          (blob) => {
            if (blob) resolve(blob);
            else reject(new Error('海报生成失败'));
          },
          'image/png',
          0.95
        );
      } catch (err) {
        if (!useB64) {
          ensureBase64BundleLoaded().then(() => {
            renderPosterBlob(Object.assign({}, options, { _forceB64: true }))
              .then(resolve)
              .catch(reject);
          });
        } else {
          reject(err);
        }
      }
    });
  }

  function buildShareCaption(members, titleText, analysis) {
    const nums = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨'];
    const lines = [`我的「${titleText}」个人喜好排名`];
    if (analysis && analysis.headline) {
      lines.push(`听歌画像：${analysis.headline}`);
    }
    lines.push('');
    members.forEach((m, idx) => {
      const reg = m.region || '华语';
      const rep = m.rep ? ` ·《${m.rep}》` : '';
      lines.push(`${nums[idx] || idx + 1} ${m.name}（${reg}${rep}）`);
    });
    lines.push('');

    const nameTags = members.slice(0, 9).map((m) => `#${m.name.replace(/\s+/g, '')}`);
    const regions = Array.from(new Set(members.map((m) => m.region).filter(Boolean))).map(
      (r) => `#${r}歌手`
    );
    const baseTags = ['#我最喜欢的九位歌手', '#华语歌手喜好排名', '#华语乐坛', '#听歌品味测试'];
    lines.push(nameTags.concat(regions, baseTags).join(' '));
    return lines.join('\n');
  }

  async function copyToClipboard(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) return true;
    } catch (_e) {
      // fallback below
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    return false;
  }

  async function downloadPosterBlob(blob, filename) {
    if (
      global.xhs &&
      global.xhs.miniTool &&
      typeof global.xhs.miniTool.saveImageToPhotosAlbum === 'function'
    ) {
      const reader = new FileReader();
      return new Promise((resolve, reject) => {
        reader.onloadend = () => {
          global.xhs.miniTool.saveImageToPhotosAlbum({
            filePath: reader.result,
            success: () => resolve('xhs'),
            fail: (e) => reject(e),
          });
        };
        reader.readAsDataURL(blob);
      });
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'chinese-singers-my-top9.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return 'download';
  }

  global.SingerShare = {
    renderPosterBlob,
    buildXiaohongshuCaption: buildShareCaption,
    buildShareCaption,
    copyToClipboard,
    downloadPosterBlob,
  };
})(window);
