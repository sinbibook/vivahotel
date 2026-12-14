(function (global) {
  'use strict';

  var ROOM_COUNT_LABELS = {
    bedroom: '침대룸',
    bathroom: '화장실',
    livingRoom: '거실',
    ondol: '온돌룸',
    kitchen: '주방'
  };

  // roomStructures[0] + "/ " + totalRoomCount 값≥1 항목 한글 나열 (room-mapper와 동일)
  function buildRoomStructure(room) {
    if (!room) return '';
    var structures = room.roomStructures || [];
    var base = structures.length ? structures[0] : '';
    var counts = room.totalRoomCount || {};
    var labels = [];
    Object.keys(ROOM_COUNT_LABELS).forEach(function (key) {
      if (counts[key] >= 1) labels.push(ROOM_COUNT_LABELS[key]);
    });
    if (base && labels.length) return base + '/ ' + labels.join(' ');
    return base || labels.join(' ');
  }

  // ── 랜딩 진입 판단 ─────────────────────────────────────────
  // index.html 진입을 landing.html 로 돌려야 하면 true. 쿼리 파라미터 없이 "어디서 왔는지(referrer)" 로 가른다.
  //   - 어드민 프리뷰 iframe → false (운영자가 "홈" 탭을 직접 볼 수 있어야 한다)
  //   - pages.landing.sections[0].enabled !== true → false (명시적으로 켠 경우만. 어드민 저장 시
  //     undefined 는 JSON 에서 키째 빠지므로, 누락을 '켜짐' 으로 보면 랜딩을 안 쓰는 숙소가 튕긴다)
  //   - 같은 사이트 안에서 넘어옴 → false (헤더 로고·메뉴, 랜딩의 자기 자신 카드)
  //   - 랜딩 카드에 등록된 연결 숙소 도메인에서 넘어옴 → false (그 숙소 랜딩의 카드를 눌러 온 경우)
  //   - 그 외(주소 직접 입력·즐겨찾기·검색/외부 링크) → true
  function shouldEnterLanding(landingPage) {
    if (window.top !== window.self) return false;

    var section = landingPage && landingPage.sections && landingPage.sections[0];
    if (!section || section.enabled !== true) return false;

    return !isFromSameSite() && !isFromLinkedProperty(section);
  }

  function getReferrerUrl() {
    try {
      return document.referrer ? new URL(document.referrer) : null;
    } catch (e) {
      return null;
    }
  }

  function isFromSameSite() {
    var ref = getReferrerUrl();
    return !!ref && ref.origin === window.location.origin;
  }

  // 크로스 도메인 referrer 는 브라우저 기본 정책상 origin 만 오므로 호스트로만 비교한다 (www. 유무는 무시).
  function isFromLinkedProperty(section) {
    var ref = getReferrerUrl();
    if (!ref) return false;

    var refHost = normalizeHost(ref.host);
    return ((section && section.about) || []).some(function (card) {
      var domain = card && typeof card.domain === 'string' ? card.domain.trim() : '';
      if (!domain) return false;
      try {
        var url = new URL(/^https?:\/\//i.test(domain) ? domain : 'https://' + domain);
        return normalizeHost(url.host) === refHost;
      } catch (e) {
        return false;
      }
    });
  }

  // 랜딩으로 이동을 시작했으면 true. location.replace 는 즉시 페이지를 떠나지 않으므로,
  // 그 사이 다른 매핑(헤더 등)이 끝나며 부르는 __tplReveal 이 index 를 잠깐 드러내지 않게 막는 데 쓴다.
  var leavingToLanding = false;

  function goToLanding() {
    leavingToLanding = true;
    window.location.replace('landing.html');
  }

  function normalizeHost(host) {
    return String(host || '').toLowerCase().replace(/^www\./, '');
  }

  function IndexMapper() {
    BaseDataMapper.call(this);
  }
  IndexMapper.prototype = Object.create(BaseDataMapper.prototype);
  IndexMapper.prototype.constructor = IndexMapper;

  IndexMapper.prototype.mapPage = function () {
    if (this.maybeRedirectToLanding()) return;

    this.mapHeroSlides();
    this.mapRoomPreview();
    this.mapSpecialPreview();
    this.mapTypingSection();
    this.mapConFooterInfo();
    this.mapDirectionsImages();
    this.mapDirectionsPreview();
    this.mapPropertyNames();
    this.updateMetaTags();

    // 슬라이드 DOM 주입 완료를 알림 → index.js에서 Swiper 초기화
    document.dispatchEvent(new CustomEvent('template:rendered', { detail: { page: 'index' } }));
  };

  // 루트 가드: 랜딩 진입 대상이면 index.html 진입을 landing.html 로 되돌린다 (판단은 shouldEnterLanding).
  IndexMapper.prototype.maybeRedirectToLanding = function () {
    if (!shouldEnterLanding(this.getPages().landing)) return false;

    goToLanding();
    return true;
  };

  // MAPPER: customFields.pages.index.sections[0].hero.images[isSelected]
  // TEXT: property.name
  IndexMapper.prototype.mapHeroSlides = function () {
    var pages = this.getPages();
    var hero = pages.index && pages.index.sections && pages.index.sections[0] && pages.index.sections[0].hero;
    if (!hero) return;

    var images = this.getSelectedImages(hero.images || []);
    var wrapper = document.querySelector('[data-index-hero-slides]');
    var propertyName = this.getPropertyName();
    if (!wrapper) return;

    wrapper.innerHTML = '';

    if (!images.length) {
      var placeholderDiv = document.createElement('div');
      placeholderDiv.className = 'swiper-slide';
      var img = document.createElement('img');
      ImageHelpers.applyPlaceholder(img);
      img.alt = propertyName || 'Hero Image';
      var titleDiv = document.createElement('div');
      titleDiv.className = 'tx1';
      titleDiv.textContent = propertyName || '';
      placeholderDiv.appendChild(img);
      placeholderDiv.appendChild(titleDiv);
      wrapper.appendChild(placeholderDiv);
      return;
    }

    images.forEach(function (img) {
      var div = document.createElement('div');
      div.className = 'swiper-slide';
      div.innerHTML = '<img src="' + img.url + '" alt="" /><div class="tx1">' + propertyName + '</div>';
      wrapper.appendChild(div);
    });
  };

  // MAPPER: customFields.roomtypes[] (+ rooms[] id매칭) → [data-index-room-slides]
  IndexMapper.prototype.mapRoomPreview = function () {
    var roomtypes = this.getRoomtypes();
    var rooms = (this.data && this.data.rooms) || [];
    var wrapper = document.querySelector('[data-index-room-slides]');
    if (!wrapper) return;

    wrapper.innerHTML = '';
    if (!roomtypes.length) return;

    var self = this;
    // 원본이 내려둔 객실은 카드도 내지 않는다 — 그룹도 없고 사진도 없으면 보여줄 게 없다.
    // 크롤러가 이름·사진을 못 읽은 경우는 groupName 이 남아 있어 여기서 걸리지 않는다.
    var visible = roomtypes.filter(function (rt) {
      return rt && (self.getRoomGroupName(rt) || (rt.images || []).length);
    });
    this.getRoomPreviewItems(visible).forEach(function (item) {
      var rt = item.roomtype;
      var roomLabel = item.label;
      var thumbUrl = self.getFirstSelectedImage((rt.images || []).filter(function (img) { return img.category === 'roomtype_thumbnail'; }));
      var matched = rooms.filter(function (r) { return r.id === rt.id; })[0];

      var div = document.createElement('div');
      div.className = 'swiper-slide';
      div.setAttribute('data-title', roomLabel);

      var img = document.createElement('img');
      if (thumbUrl) { img.src = thumbUrl; } else { ImageHelpers.applyPlaceholder(img); }
      img.alt = roomLabel;

      var a = document.createElement('a');
      a.href = self.getRoomMenuLink(rt, 'id');
      a.className = 'tx';
      a.innerHTML =
        '<div class="tx1">' + roomLabel + '</div>' +
        '<div class="tx2">' + buildRoomStructure(matched) + '</div>' +
        '<div class="more"></div>';

      div.appendChild(img);
      div.appendChild(a);
      wrapper.appendChild(div);
    });
  };

  IndexMapper.prototype.mapSpecialPreview = function () {
    var facilities = this.getProperty().facilities || [];
    var wrapper = document.querySelector('[data-index-facility-slides]');
    if (!wrapper) return;

    wrapper.innerHTML = '';

    // facilities가 없으면 placeholder 표시
    if (!facilities.length) {
      for (var i = 0; i < 6; i++) {
        var div = document.createElement('div');
        div.className = 'swiper-slide';
        div.setAttribute('data-title', '');

        var a = document.createElement('a');
        a.href = '#';

        var imgWrap = document.createElement('div');
        imgWrap.className = 'img';
        imgWrap.style.backgroundColor = '#f0f0f0';
        imgWrap.style.display = 'flex';
        imgWrap.style.alignItems = 'center';
        imgWrap.style.justifyContent = 'center';
        imgWrap.style.backgroundImage = ImageHelpers.EMPTY_IMAGE_SVG;
        imgWrap.style.backgroundRepeat = 'no-repeat';
        imgWrap.style.backgroundPosition = 'center';
        imgWrap.style.backgroundSize = 'cover';

        var noImageText = document.createElement('div');
        noImageText.textContent = 'No Image';
        noImageText.style.fontSize = '24px';
        noImageText.style.color = '#999';
        noImageText.style.fontFamily = 'sans-serif';
        noImageText.style.pointerEvents = 'none';
        imgWrap.appendChild(noImageText);

        var more = document.createElement('div');
        more.className = 'more';

        a.appendChild(imgWrap);
        a.appendChild(more);
        div.appendChild(a);
        wrapper.appendChild(div);
      }
      return;
    }

    facilities.forEach(function (f) {
      var imgUrl = this.getFirstSelectedImage(f.images || []);
      var div = document.createElement('div');
      div.className = 'swiper-slide';
      div.setAttribute('data-title', f.name || '');

      var a = document.createElement('a');
      a.href = 'facility.html?id=' + f.id;

      var imgWrap = document.createElement('div');
      imgWrap.className = 'img';
      imgWrap.style.display = 'flex';
      imgWrap.style.alignItems = 'center';
      imgWrap.style.justifyContent = 'center';

      if (imgUrl) {
        imgWrap.style.backgroundImage = 'url(' + imgUrl + ')';
        imgWrap.style.backgroundPosition = 'center';
        imgWrap.style.backgroundSize = 'cover';
      } else {
        imgWrap.style.backgroundColor = '#f0f0f0';
        imgWrap.style.backgroundImage = ImageHelpers.EMPTY_IMAGE_SVG;
        imgWrap.style.backgroundRepeat = 'no-repeat';
        imgWrap.style.backgroundPosition = 'center';
        imgWrap.style.backgroundSize = 'cover';

        var noImageText = document.createElement('div');
        noImageText.textContent = 'No Image';
        noImageText.style.fontSize = '24px';
        noImageText.style.color = '#999';
        noImageText.style.fontFamily = 'sans-serif';
        noImageText.style.pointerEvents = 'none';
        imgWrap.appendChild(noImageText);
      }

      var more = document.createElement('div');
      more.className = 'more';

      a.appendChild(imgWrap);
      a.appendChild(more);
      div.appendChild(a);
      wrapper.appendChild(div);
    }, this);
  };

  // MAPPER: property.name → typing1 (타이핑 섹션)
  // MAPPER: customFields.pages.index.sections[0].closing.title + description
  // Fallback: propertyName + hardcoding
  IndexMapper.prototype.mapTypingSection = function () {
    var pages = this.getPages();
    var closing = pages.index && pages.index.sections && pages.index.sections[0] && pages.index.sections[0].closing;
    var propertyName = this.getPropertyName();
    var typing1El = document.querySelector('#typing1');
    var typing2El = document.querySelector('#typing2');

    // 이전 타이핑 중복 방지: 요소를 완전히 비우기
    if (typing1El) typing1El.innerHTML = '';
    if (typing2El) typing2El.innerHTML = '';

    // typing1: closing.title 또는 propertyName + '에서 사랑하는 사람들과 함께'
    if (typing1El) {
      if (closing && closing.title) {
        typing1El.textContent = closing.title;
      } else {
        typing1El.textContent = propertyName + '에서 사랑하는 사람들과 함께';
      }
    }

    // typing2: closing.description 또는 '특별하고 소중한 시간을 보내보세요'
    if (typing2El) {
      if (closing && closing.description) {
        typing2El.textContent = closing.description;
      } else {
        typing2El.textContent = '특별하고 소중한 시간을 보내보세요';
      }
    }

    // 타이핑 효과 실행
    if (window.typingEffect) {
      window.typingEffect(
        jQuery('#typing1'),
        jQuery('#typing2'),
        jQuery('#cursor1'),
        jQuery('#cursor2'),
        jQuery('.typing-container')
      );
    }
  };

  // MAPPER: customFields.pages.index.sections[0].signature.images[isSelected] → con5 이미지
  IndexMapper.prototype.mapDirectionsImages = function () {
    var pages = this.getPages();
    var signature = pages.index && pages.index.sections && pages.index.sections[0] && pages.index.sections[0].signature;
    if (!signature) return;

    var selectedImages = this.getSelectedImages(signature.images || []);
    var imgWrap = document.querySelector('.con5 .imgWrap');
    if (!imgWrap) return;

    imgWrap.innerHTML = '';

    // selectedImages가 없으면 2개의 placeholder 생성
    if (!selectedImages || !selectedImages.length) {
      for (var i = 0; i < 2; i++) {
        var img = document.createElement('img');
        ImageHelpers.applyPlaceholder(img);
        img.alt = '';
        img.setAttribute('data-aos', 'fade-up');
        imgWrap.appendChild(img);
      }
      return;
    }

    // selectedImages가 있으면 이미지 생성 (최대 2개)
    selectedImages.slice(0, 2).forEach(function (imgData, index) {
      var img = document.createElement('img');
      if (imgData && imgData.url) {
        img.src = imgData.url;
      } else {
        ImageHelpers.applyPlaceholder(img);
      }
      img.alt = '';
      img.setAttribute('data-aos', 'fade-up');
      imgWrap.appendChild(img);
    });
  };

  // MAPPER: property.address → con5 주소 텍스트
  IndexMapper.prototype.mapDirectionsPreview = function () {
    var address = this.getProperty().address || '';
    var el = document.querySelector('[data-directions-address]');
    if (el) el.textContent = address;
  };

  // MAPPER: customFields.property.name + customFields.property.nameEn → con4 하단 숙소명 영역
  IndexMapper.prototype.mapConFooterInfo = function () {
    var nameKr = this.getPropertyName();
    var nameEn = this.getPropertyNameEn();

    // t1: 숙소 한글명
    var t1El = document.querySelector('.con4 .t0 .t1');
    if (t1El) {
      t1El.textContent = nameKr;
    }

    // t2: "Welcome To [숙소 영문명]"
    var t2El = document.querySelector('.con4 .t0 .t2');
    if (t2El) {
      t2El.textContent = 'Welcome To ' + nameEn;
    }
  };

  // MAPPER: homepage.customFields.property.name → 숙소명 표기 요소들
  IndexMapper.prototype.mapPropertyNames = function () {
    var name = this.getPropertyName();
    document.querySelectorAll('[data-property-name]').forEach(function (el) {
      el.textContent = name;
    });
  };

  document.addEventListener('DOMContentLoaded', function () {
    if (window.parent !== window) return;
    var mapper = new IndexMapper();
    mapper.initialize();
    global.indexMapperInstance = mapper;
  });

  // 조기 랜딩 가드 — 매핑을 기다리지 않고 이 스크립트가 로드되자마자 랜딩 여부부터 판단한다.
  //   standalone 에서는 preview-handler 가 어드민 데이터를 2초 기다린 뒤에야 index 를 매핑하는데,
  //   그 사이 헤더 매핑이 렌더 게이트를 먼저 풀어 매핑 전 index(히어로 < > 화살표 등)가 보였다가
  //   랜딩으로 넘어갔다. 판단이 끝날 때까지 __tplReveal 을 붙잡아 둔다.
  //   - 랜딩 진입 대상(shouldEnterLanding) → 화면을 풀지 않고 곧장 landing.html. 이동 판단 뒤에 헤더 매핑이
  //     끝나며 노출을 요청해도 무시한다 (판단 = 노출 허용으로 보면 페이지를 떠나기 직전 index 가 비친다)
  //   - 그 외 → 붙잡아 둔 노출을 그대로 진행 (기존과 같은 화면. JSON 한 번 더 읽는 시간만큼 늦게 뜰 수 있다)
  //   - 네트워크 실패/지연 대비 3초 뒤에는 무조건 판단을 끝낸다 (head 의 렌더 게이트 타임아웃과 같은 값)
  //   iframe(어드민 프리뷰)·내부 이동은 JSON 을 읽기 전에 바로 건너뛴다 (어차피 랜딩으로 안 보낸다).
  (function earlyLandingGate() {
    if (window.top !== window.self) return;
    if (isFromSameSite()) return;

    var reveal = window.__tplReveal;
    var decided = false;
    var pending = false;

    function finish() {
      if (decided) return;
      decided = true;
      if (pending && reveal) reveal();
    }

    window.__tplReveal = function () {
      if (leavingToLanding) return; // 랜딩으로 떠나는 중 — 노출하지 않는다
      if (decided) {
        if (reveal) reveal();
      } else {
        pending = true;
      }
    };

    setTimeout(function () {
      pending = true;
      finish();
    }, 3000);

    fetch('standard-template-data.json?t=' + Date.now())
      .then(function (res) {
        return res.json();
      })
      .then(function (data) {
        var customFields = (data && data.homepage && data.homepage.customFields) || (data && data.customFields) || {};
        var landing = customFields.pages && customFields.pages.landing;
        if (!decided && shouldEnterLanding(landing)) {
          decided = true;
          goToLanding(); // 노출하지 않고 이동한다 (이후 들어오는 노출 요청은 무시)
          return;
        }
        finish();
      })
      .catch(finish);
  })();

  global.IndexMapper = IndexMapper;
})(window);
