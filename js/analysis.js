/**
 * Chinese Singers Personal Preference & Music Taste Analysis Engine
 * Generates an Apple Music Replay-style personal listener profile from the user's Top 9 favorite singers.
 */
(function (global) {
  'use strict';

  const TAG_PROFILES = {
    '时代金曲记忆': {
      headline: '钟情国民旋律的「时代金曲长期主义者」',
      desc: '能留住你的从来不是一时热闹的网络神曲，而是前奏一响就能跨越十年、人人都能跟着哼唱的时代经典。',
    },
    '极致唱功派': {
      headline: '对现场统治力挑剔的「殿堂级唱功鉴赏家」',
      desc: '你极其看重歌手的硬核声乐实力与 Live 爆发力，稳定、辽阔且富有张力的嗓音最能彻底征服你的耳朵。',
    },
    '深情叙事感': {
      headline: '最看重情感共鸣的「走心叙事派听众」',
      desc: '技巧之外你更在乎情绪的真诚度——那些开口第一句就像在耳边讲故事、能唱进人心事里的歌手最让你偏爱。',
    },
    '全能唱作人': {
      headline: '偏爱鲜明作者性的「全能唱作人拥趸」',
      desc: '你格外欣赏拥有完整个人音乐宇宙的创作者，词曲编唱统一的独特表达比流水线情歌更能打动你。',
    },
    '粤语港乐情怀': {
      headline: '深陷红馆黄金岁月的「纯正港乐情怀派」',
      desc: '粤语歌特有的咬字韵味、都市宿命感与黄金年代的词曲质感，始终占据着你私人歌单最核心的位置。',
    },
    '诗意人文派': {
      headline: '追求词曲精神厚度的「诗意人文听众」',
      desc: '你把音乐当作审视内心与生活的介质，克制、隽永、带有文学质感的表达最能与你产生深层精神共振。',
    },
    'R&B与律动先锋': {
      headline: '耳朵极具现代感的「华语 R&B 与律动控」',
      desc: '你对转音细节、节奏律动与编曲高级感非常敏感，兼具都市松弛感与先锋审美的歌手最对你的胃口。',
    },
    '摇滚与乐队魂': {
      headline: '永远热泪盈眶的「摇滚现场与理想主义者」',
      desc: '不妥协的态度、直击胸腔的鼓点与蓬勃的生命力最能点燃你，真诚而滚烫的现场灵魂是你的终极偏爱。',
    },
    '清亮治愈声线': {
      headline: '偏爱纯净陪伴感的「清亮治愈声线捕手」',
      desc: '干净透亮、毫无杂质的声线是你的日常精神解药，温柔舒展的演绎总能让你在喧嚣里瞬间安静下来。',
    },
    '舞台魅力王者': {
      headline: '追求极致视听张力的「全开麦舞台控」',
      desc: '你偏爱天生属于聚光灯的舞台王者——强大的气场掌控力与无可替代的个人巨星魅力最让你折服。',
    },
    '青春校园记忆': {
      headline: '耳机里住着盛夏的「华语青春记忆收藏家」',
      desc: '你的歌手偏好藏着满满的青春印记，那些陪伴过校园时光与成长心事的声音，至今听来依然让人心动。',
    },
    '独立个性审美': {
      headline: '拒绝千篇一律的「独立先锋品味玩家」',
      desc: '你的听歌口味极具个人主见，不随波逐流、风格鲜明且自带高辨识度的音乐人最容易成为你的私藏。',
    },
    '醇厚岁月质感': {
      headline: '懂得品味时间沉淀的「经典醇厚声格控」',
      desc: '你钟情历经岁月打磨后愈发从容醇厚的嗓音，不炫技却字字千钧，越反复聆听越有余韵。',
    },
    'OST情感杀手': {
      headline: '自带画面感滤镜的「影视金曲共情派」',
      desc: '极具宿命感与画面张力的声音最能击中你，每一首都像一部浓缩的电影，把情绪烘托到极致。',
    },
    '元气流行偶像': {
      headline: '偏爱鲜活感染力的「现代流行风尚派」',
      desc: '抓耳的旋律、明快的节奏与鲜活的舞台表现力最合你心意，听歌对你而言就是最直接的快乐能量。',
    },
    '民谣烟火气息': {
      headline: '钟情人间烟火的「质朴叙事与民谣听众」',
      desc: '一把吉他、几句平实却戳心的歌词最能打动你，唱尽平凡生活悲欢的真诚歌者永远在你的榜单前列。',
    },
  };

  function analyzeTopSingers(members, context = {}) {
    const total = (members || []).length;
    if (total === 0) {
      return {
        headline: '尚未生成你的个人歌手偏好榜',
        lines: ['这一局你全程跳过，还没有选出偏爱的歌手。重新开启一局，挑出常驻你歌单的名字吧。'],
        tagPills: [],
        regionPills: [],
        seenCount: context.seenCount || 0,
      };
    }

    const tagCounts = new Map();
    const regionCounts = new Map();
    const eraCounts = new Map();
    let femaleCount = 0;
    let maleCount = 0;

    members.forEach((m, rankIdx) => {
      const tags = Array.isArray(m.tags) && m.tags.length ? m.tags : ['独特音乐风格'];
      // Weight higher-ranked favorite singers slightly stronger
      const rankBoost = rankIdx < 3 ? 1.25 : 1.0;
      tags.forEach((t, idx) => {
        const w = (idx === 0 ? 1.2 : 1.0) * rankBoost;
        tagCounts.set(t, (tagCounts.get(t) || 0) + w);
      });

      const reg = m.region || m.group || '华语';
      regionCounts.set(reg, (regionCounts.get(reg) || 0) + 1);

      const era = m.era || '实力派';
      eraCounts.set(era, (eraCounts.get(era) || 0) + 1);

      if (m.gender === 'female') femaleCount++;
      else if (m.gender === 'male') maleCount++;
    });

    const sortedTags = Array.from(tagCounts.entries()).sort((a, b) => b[1] - a[1]);
    const topTag = sortedTags[0] ? sortedTags[0][0] : '';
    const profile = TAG_PROFILES[topTag] || {
      headline: '极具个人主见的华语音乐品味',
      desc: `这 ${total} 位歌手构成了你独树一帜的私人常听阵容，兼顾作品质感与声音辨识度。`,
    };

    const rawTopTagCount = members.filter((m) => (m.tags || []).includes(topTag)).length;
    const tagThreshold = Math.max(3, Math.ceil((total * 2) / 3));

    const lines = [profile.desc];

    if (rawTopTagCount >= tagThreshold && topTag) {
      lines.push(`你的 Top ${total} 里有 ${rawTopTagCount} 位都代表了「${topTag}」方向，听歌偏好非常清晰且纯粹。`);
    } else if (sortedTags.length >= 2) {
      lines.push(`你的私人歌单核心由「${sortedTags[0][0]}」与「${sortedTags[1][0]}」共同驱动，既重旋律耐听度也重歌手个人表达。`);
    }

    // Regional music spectrum
    const sortedRegions = Array.from(regionCounts.entries()).sort((a, b) => b[1] - a[1]);
    if (context.regionFilter === 'all' || !context.regionFilter) {
      const [topReg, topRegCnt] = sortedRegions[0];
      if (topRegCnt >= Math.max(4, Math.ceil(total * 0.55))) {
        const regFlavor = {
          '香港': `榜单中有 ${topRegCnt} 位中国香港歌手，粤语流行与红馆黄金时代的音乐底色对你的影响极深。`,
          '台湾': `榜单中有 ${topRegCnt} 位中国台湾歌手，千禧年前后宝岛华语流行巅峰期的词曲审美最契合你。`,
          '内地': `榜单中有 ${topRegCnt} 位中国内地歌手，扎实的现场唱功与当代原创唱作力量最能打动你。`,
        };
        lines.push(regFlavor[topReg] || `其中 ${topRegCnt} 位来自${topReg}乐坛，地域音乐偏好十分鲜明。`);
      } else if (sortedRegions.length >= 3) {
        lines.push('内地、香港、台湾歌手均衡上榜，你的听歌版图跨越地域，只要作品够硬就能进入你的常听列表。');
      }
    }

    // Era preference line
    const classicCount = (eraCounts.get('传奇经典') || 0) + (eraCounts.get('黄金年代') || 0);
    const modernCount = (eraCounts.get('中生代实力') || 0) + (eraCounts.get('新生代人气') || 0);
    const eraThreshold = Math.max(4, Math.ceil((total * 2) / 3));

    if (classicCount >= eraThreshold) {
      lines.push('你的偏好明显向传奇与黄金年代倾斜——经得起二十年反复播放的经典唱片，始终是你心中的华语天花板。');
    } else if (modernCount >= eraThreshold) {
      lines.push('中生代与新生代音乐人占据主导，你始终保持着对当下华语乐坛实力唱将与新锐创作的敏锐共鸣。');
    } else {
      lines.push('从殿堂级乐坛前辈到当打之年的中生代、新生代悉数在列，你的听歌光谱横跨多个世代。');
    }

    // Vocal gender preference in mixed pool
    if ((context.genderFilter === 'all' || !context.genderFilter) && total >= 6) {
      if (femaleCount > 0 && maleCount > 0 && Math.abs(femaleCount - maleCount) <= 3) {
        lines.push(`男女歌手比例 ${maleCount}:${femaleCount} 分布均衡，男声的叙事厚度与女声的细腻张力你同样欣赏。`);
      } else if (femaleCount >= Math.ceil(total * 0.75)) {
        lines.push(`在全部歌手池中你选出了 ${femaleCount} 位女歌手，华语女声细腻丰富的情感表达最能击中你。`);
      } else if (maleCount >= Math.ceil(total * 0.75)) {
        lines.push(`在全部歌手池中你选出了 ${maleCount} 位男歌手，极具故事感与力量感的华语男声是你的绝对主力。`);
      }
    }

    const tagPills = sortedTags.slice(0, 4).map(([t]) => t);
    const regionPills = sortedRegions
      .filter(([, cnt]) => cnt >= 1)
      .map(([reg, cnt]) => `${reg} ×${cnt}`);

    return {
      headline: profile.headline,
      lines: lines.slice(0, 4),
      tagPills,
      regionPills,
      seenCount: context.seenCount || 0,
    };
  }

  global.SingerAnalysis = {
    analyzeTopSingers,
  };
})(window);
