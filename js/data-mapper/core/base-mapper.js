(function (global) {
  'use strict';

  function BaseDataMapper() {
    this.data = null;
    this.isDataLoaded = false;
  }

  BaseDataMapper.prototype.initialize = function () {
    var self = this;
    var url = 'standard-template-data.json?t=' + Date.now();
    return fetch(url)
      .then(function (res) {
        if (!res.ok) throw new Error('Failed to load standard-template-data.json');
        return res.json();
      })
      .then(function (json) {
        // 프리뷰: admin 데이터가 이미 도착했다면 standard 데이터로 덮어쓰지 않음
        // (덮어쓰면 메뉴/매핑이 잘못된 객실명 등으로 고착될 수 있음)
        if (window.previewHandler && window.previewHandler.adminDataReceived) return;
        self.data = json;
        self.isDataLoaded = true;
        self.mapPage();
        if (window.__tplReveal) window.__tplReveal(); // 매핑 완료 → 화면 노출(페이드인)
      })
      .catch(function (err) {
        console.error('[BaseDataMapper] initialize error:', err);
        if (window.__tplReveal) window.__tplReveal(); // 실패해도 화면은 노출
      });
  };

  BaseDataMapper.prototype.mapPage = function () {};

  BaseDataMapper.prototype.updateData = function (newData) {
    this.data = newData;
    this.isDataLoaded = true;
    this.mapPage();
    if (window.__tplReveal) window.__tplReveal(); // 매핑 완료 → 화면 노출(페이드인)
  };

  // 이용안내에서 채널 전용 블록 걷어내기
  //
  // 어드민은 블록정보 탭의 켜진 블록을 `[블록명]\n내용` 으로 이어 붙여 `property.usageGuide` 를 만든다.
  // 2026-12-04 에 생긴 Trip 채널 문구 블록 4개(info_intro 소개 · info_resv 예약안내 ·
  // info_traffic 교통정보 · info_etc_airbnb 시설안내(에어비앤비))도 어드민이 채널 전용으로
  // 빼지 않아 이용안내 뒤에 붙는다. 내용이 앞 블록(입퇴실 · 인원추가 · 바베큐 · 애견)을
  // 통째로 되풀이해서 홈페이지 이용안내가 두세 번 중복으로 보였다(2026-12-07 강릉 수와래).
  // ⚠️ 블록 머리(`[블록명]`)는 첫 줄이거나 빈 줄 바로 다음 줄이다 — 블록 안 소제목
  //    (`[주변관광지]` 처럼 머리 바로 아래 붙은 줄)은 머리로 보지 않는다.
  // ⚠️ 다 걷어내 비면 '' 를 돌려줘 호출부 firstText 가 다음 폴백으로 넘어가게 한다.
  var CHANNEL_BLOCK_TITLES = ['소개', '예약안내', '교통정보', '시설안내(에어비앤비)'];
  BaseDataMapper.prototype.stripChannelBlocks = function (value) {
    if (value === null || value === undefined) return value;
    var lines = String(value).replace(/\r\n?/g, '\n').split('\n');
    var out = [];
    var skipping = false;
    for (var i = 0; i < lines.length; i++) {
      var m = /^\[(.+)\]$/.exec(lines[i].trim());
      if (m && (i === 0 || lines[i - 1].trim() === '')) {
        skipping = CHANNEL_BLOCK_TITLES.indexOf(m[1].trim()) !== -1;
      }
      if (!skipping) out.push(lines[i]);
    }
    return out
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  };

  // ── 데이터 접근 헬퍼 ──────────────────────────────────────
  BaseDataMapper.prototype.getProperty = function () {
    return (this.data && this.data.property) || {};
  };

  BaseDataMapper.prototype.getHomepage = function () {
    return (this.data && this.data.homepage) || {};
  };

  BaseDataMapper.prototype.getCustomFields = function () {
    return this.getHomepage().customFields || {};
  };

  // customFields.roomtypes (localhost / preview 경로 모두 대응)
  BaseDataMapper.prototype.getRoomtypes = function () {
    var cf = this.getCustomFields();
    if (cf.roomtypes && cf.roomtypes.length) return cf.roomtypes;
    if (this.data && this.data.customFields && this.data.customFields.roomtypes) {
      return this.data.customFields.roomtypes;
    }
    return cf.roomtypes || [];
  };

  BaseDataMapper.prototype.getPages = function () {
    // localhost 경로: this.data.homepage.customFields.pages
    var pagesFromHomepage = this.getCustomFields().pages;
    if (pagesFromHomepage && Object.keys(pagesFromHomepage).length > 0) {
      return pagesFromHomepage;
    }

    // preview 경로: this.data.customFields.pages
    if (this.data && this.data.customFields && this.data.customFields.pages) {
      return this.data.customFields.pages;
    }

    return {};
  };

  // customFields.property.name 우선, 없으면 property.name
  BaseDataMapper.prototype.getPropertyName = function () {
    var cf = this.getCustomFields();
    if (cf.property && cf.property.name) return cf.property.name;
    return this.getProperty().name || '';
  };

  // customFields.property.nameEn 우선, 없으면 property.nameEn
  BaseDataMapper.prototype.getPropertyNameEn = function () {
    var cf = this.getCustomFields();
    if (cf.property && cf.property.nameEn) return cf.property.nameEn;
    return this.getProperty().nameEn || '';
  };

  // homepage.images[0].logo 중 isSelected인 URL
  BaseDataMapper.prototype.getLogo = function () {
    var hp = this.getHomepage();
    var images = hp.images;
    if (!images || !images[0] || !images[0].logo) return '';
    var logos = images[0].logo;
    var selected = logos.find(function (l) { return l.isSelected; });
    return selected ? selected.url : (logos[0] ? logos[0].url : '');
  };

  // property.realtimeBookingId
  // realtimeBookingId 는 "실시간예약링크" 같은 플레이스홀더/설명 문구가 그대로 들어올 수 있다.
  // 그걸 href 로 쓰면 상대경로로 해석돼 404 페이지로 이동하므로,
  // 실제 URL 로 보일 때만 링크로 취급하고 그 외에는 '#!'(비활성) 로 처리한다.
  BaseDataMapper.prototype.getBookingUrl = function () {
    var raw = this.getProperty().realtimeBookingId;
    if (typeof raw !== 'string') return '#!';

    var v = raw.trim();
    if (!v || v === '#!') return '#!';

    if (/^https?:\/\//i.test(v)) return v;      // http(s)://...
    if (/^\/\//.test(v)) return 'https:' + v;   // //도메인/...

    // 프로토콜 없이 도메인만 들어온 경우(booking.example.com/abc)는 https 를 붙여준다
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([\/?#]|$)/i.test(v)) return 'https://' + v;

    return '#!';
  };

  // ── 이미지 헬퍼 ──────────────────────────────────────────
  // isSelected=true인 이미지를 sortOrder 순으로 반환
  BaseDataMapper.prototype.getSelectedImages = function (images) {
    if (!images || !images.length) return [];
    return images
      .filter(function (img) { return img.isSelected; })
      .sort(function (a, b) { return a.sortOrder - b.sortOrder; });
  };

  // 첫 번째 isSelected 이미지의 URL
  BaseDataMapper.prototype.getFirstSelectedImage = function (images) {
    var list = this.getSelectedImages(images);
    return list.length ? list[0].url : '';
  };

  // 객실 평면도 소스.
  // 크롤러가 원본 객실 상세의 평면도 영역에서 이미지를 찾았을 때만 이 필드/카테고리를 채운다.
  // ⚠️ 제목·설명 자리가 없다. 도면 이미지 한 장이 전부다.
  BaseDataMapper.prototype.getRoomFloorplanImages = function (roomtype) {
    if (!roomtype) return [];

    var direct =
      roomtype.floorplanImages ||
      roomtype.floorplans ||
      (roomtype.floorplan && roomtype.floorplan.images) ||
      [];
    if (direct && !Array.isArray(direct)) direct = [direct];

    if (direct.length) {
      var selectedDirect = this.getSelectedImages(direct);
      return selectedDirect.length ? selectedDirect : direct;
    }

    var images = roomtype.images || [];
    var filtered = images.filter(function (img) {
      return /^(roomtype_)?floorplan$|^room_floorplan$|^floor_plan$/i.test(img.category || '');
    });
    var selected = this.getSelectedImages(filtered);
    return selected.length ? selected : filtered.slice();
  };

  BaseDataMapper.prototype.getRoomFloorplanImage = function (roomtype) {
    var images = this.getRoomFloorplanImages(roomtype);
    return images.length ? images[0] : null;
  };

    // 데이터 변환 (스네이크 케이스 → 카멜 케이스)
  BaseDataMapper.prototype.convertToCamelCase = function (obj) {
    if (Array.isArray(obj)) {
      return obj.map((item) => this.convertToCamelCase(item));
    } else if (obj !== null && typeof obj === 'object') {
      return Object.keys(obj).reduce((result, key) => {
        const camelKey = key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
        result[camelKey] = this.convertToCamelCase(obj[key]);
        return result;
      }, {});
    }
    return obj;
  };

// ── DOM 유틸 ────────────────────────────────────────────
  BaseDataMapper.prototype.setTextIfExist = function (selector, value) {
    var el = document.querySelector(selector);
    if (el && value !== undefined && value !== null) el.textContent = value;
  };

  BaseDataMapper.prototype.setAttrIfExist = function (selector, attr, value) {
    var el = document.querySelector(selector);
    if (el && value) el.setAttribute(attr, value);
  };

  BaseDataMapper.prototype.setAllAttr = function (selector, attr, value) {
    document.querySelectorAll(selector).forEach(function (el) {
      if (value) el.setAttribute(attr, value);
    });
  };

  BaseDataMapper.prototype.toPhoneList = function (value) {
    var fallbackPhone = '1833-9306';
    var list = [];
    if (Array.isArray(value)) {
      list = value.filter(function (v) { return typeof v === 'string' && v.trim(); });
    } else if (typeof value === 'string' && value.trim()) {
      list = [value];
    }
    return list.length > 0 ? list : [fallbackPhone];
  };

  // ── SEO 메타태그 업데이트 ──────────────────────────────────────
  BaseDataMapper.prototype.getRoomGroupName = function (roomtype) {
    return String((roomtype && roomtype.groupName) || '').trim();
  };

  BaseDataMapper.prototype.hasRoomGroups = function (roomtypes) {
    var self = this;
    return (roomtypes || []).some(function (rt) {
      return !!self.getRoomGroupName(rt);
    });
  };

  BaseDataMapper.prototype.getRoomMenuItems = function (roomtypes, resolveName) {
    var self = this;
    var list = roomtypes || [];
    if (!this.hasRoomGroups(list)) {
      return list.map(function (rt) { return { label: resolveName ? resolveName(rt) : (rt && rt.name) || '', roomtype: rt, roomtypes: [rt] }; });
    }
    var seen = {};
    var items = [];
    list.forEach(function (rt) {
      var groupName = self.getRoomGroupName(rt);
      // 그룹 숙소에서는 미그룹 객실을 메뉴에 내지 않는다.
      // 원본 헤더가 그룹만 노출하고, 미그룹 객실은 목록 / Room Preview 로만 도달한다.
      if (!groupName) return;

      var label = groupName || (resolveName ? resolveName(rt) : (rt && rt.name) || '');
      if (!String(label).trim()) return;
      var key = groupName ? 'group:' + groupName : 'room:' + rt.id;
      if (!seen[key]) {
        seen[key] = { label: label, groupName: groupName, roomtype: rt, roomtypes: [rt] };
        items.push(seen[key]);
      } else { seen[key].roomtypes.push(rt); }
    });
    return items;
  };

  // Room Preview 카드 목록 (index · layout-map · room 공용).
  // 그룹 숙소는 원본(vivahotel)처럼 그룹당 카드 1장 — 그룹명을 보여주고 그룹의 첫 객실 상세로 연결한다.
  // 그룹이 없는 객실은 객실명으로 한 장씩 낸다.
  BaseDataMapper.prototype.getRoomPreviewItems = function (roomtypes) {
    var self = this;
    var seen = {};
    return (roomtypes || []).reduce(function (items, rt) {
      if (!rt) return items;
      var groupName = self.getRoomGroupName(rt);
      if (groupName) {
        if (seen['group:' + groupName]) return items;
        seen['group:' + groupName] = true;
      }
      var label = groupName || String(rt.name || '').trim();
      if (label) items.push({ label: label, roomtype: rt });
      return items;
    }, []);
  };

  BaseDataMapper.prototype.getRoomMenuLabel = function (item) { return (item && item.label) || ''; };
  BaseDataMapper.prototype.getRoomMenuRoomtype = function (item) { return (item && item.roomtype) || item; };
  BaseDataMapper.prototype.getRoomMenuLink = function (item, paramName) {
    var roomtype = this.getRoomMenuRoomtype(item);
    return 'room.html?' + (paramName || 'room_id') + '=' + encodeURIComponent(roomtype && roomtype.id);
  };
  BaseDataMapper.prototype.isRoomMenuItemActive = function (item, currentId) {
    if (!item || !currentId) return false;
    return (item.roomtypes || []).some(function (rt) { return String(rt && rt.id) === String(currentId); });
  };

  // 객실 미리보기(layout-map) 사용 여부.
  // layout-map.html 이 404 로 보내는 기준과 같아야 한다 — 섹션이 없거나 enabled=false 면 꺼짐.
  // 헤더 "미리보기" 링크와 room.html 객실 탭 첫 칸 "미리보기" 도 이 기준으로 숨긴다.
  BaseDataMapper.prototype.isLayoutMapEnabled = function () {
    var page = this.getPages().layoutMap;
    var section = page && page.sections && page.sections[0];
    return Boolean(section) && section.enabled !== false;
  };

  BaseDataMapper.prototype.updateMetaTags = function (pageSEO) {
    var hp = this.getHomepage();
    var globalSEO = (hp && hp.seo) || {};
    var finalSEO = Object.assign({}, globalSEO, pageSEO || {});

    if (Object.keys(finalSEO).length > 0) {
      this.updateSEOInfo(finalSEO);
    }
  };

  BaseDataMapper.prototype.updateSEOInfo = function (seo) {
    if (!seo) return;

    // name 기반 meta 태그를 upsert (값 없으면 태그 생성 안 함 → 빈 태그 방지)
    function upsertMetaByName(name, content) {
      if (!content) return;
      var meta = document.head.querySelector('meta[name="' + name + '"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.setAttribute('name', name);
        document.head.appendChild(meta);
      }
      meta.setAttribute('content', content);
    }

    if (seo.title) {
      var titleEl = document.querySelector('title') || document.querySelector('title[data-page-title]');
      if (titleEl) titleEl.textContent = seo.title;
    }

    upsertMetaByName('description', seo.description);
    upsertMetaByName('keywords', seo.keywords);
    upsertMetaByName('naver-site-verification', seo.naverSiteVerification);
    upsertMetaByName('google-site-verification', seo.googleSiteVerification);
  };

  global.BaseDataMapper = BaseDataMapper;
})(window);
