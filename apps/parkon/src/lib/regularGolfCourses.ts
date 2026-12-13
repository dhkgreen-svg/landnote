import type { Course, HoleMetadata } from '@/types/parkon';

export function generateStandardGolf18Holes(): HoleMetadata[] {
  // OUT (1~9H) = 36, IN (10~18H) = 36, Total = 72
  const pars = [4, 4, 3, 5, 4, 3, 4, 4, 5, 4, 3, 4, 5, 4, 4, 3, 4, 5];
  const dists = [355, 380, 155, 495, 370, 165, 390, 360, 510, 365, 160, 385, 505, 375, 395, 170, 370, 515];
  return pars.map((par, idx) => ({
    hole: idx + 1,
    par,
    distanceMeter: dists[idx] || 360,
    isVerified: true,
    tip: idx < 9 ? `OUT ${idx + 1}번 홀 · 페어웨이 중앙 공략` : `IN ${idx + 1}번 홀 · 그린 경사 확인`,
  }));
}

function generateGolfHoles(totalHoles: number): HoleMetadata[] {
  const base18 = generateStandardGolf18Holes();
  const out: HoleMetadata[] = [];
  for (let i = 0; i < totalHoles; i++) {
    const tmpl = base18[i % 18];
    out.push({
      ...tmpl,
      hole: i + 1,
    });
  }
  return out;
}

interface GolfSeed {
  id: string;
  name: string;
  region: string;
  address: string;
  country?: 'KR' | 'JP';
  regionJa?: string;
  addressJa?: string;
  totalHoles?: number;
  aliases?: string[];
}

const REGULAR_GOLF_SEEDS: GolfSeed[] = [
  // 서울 · 경기 (수도권)
  { id: 'golf-kr-namseoul', name: '남서울CC', region: '경기 성남시', address: '경기도 성남시 분당구 판교백현로 140', aliases: ['남서울컨트리클럽'] },
  { id: 'golf-kr-anyang', name: '안양CC', region: '경기 군포시', address: '경기도 군포시 군포로 364', aliases: ['안양컨트리클럽', '안양베네스트'] },
  { id: 'golf-kr-88cc', name: '88CC', region: '경기 용인시', address: '경기도 용인시 기흥구 석성로 521번길 169', totalHoles: 36, aliases: ['팔팔CC', '88컨트리클럽'] },
  { id: 'golf-kr-lakeside', name: '레이크사이드CC', region: '경기 용인시', address: '경기도 용인시 처인구 모현읍 능원로 181', totalHoles: 54, aliases: ['레이크사이드'] },
  { id: 'golf-kr-suwon', name: '수원CC', region: '경기 용인시', address: '경기도 용인시 기흥구 기흥단지로 380', totalHoles: 36, aliases: ['수원컨트리클럽'] },
  { id: 'golf-kr-giheung', name: '기흥CC', region: '경기 화성시', address: '경기도 화성시 동탄면 동탄산단2길 8', totalHoles: 36, aliases: ['기흥컨트리클럽'] },
  { id: 'golf-kr-hanwon', name: '한원CC', region: '경기 용인시', address: '경기도 용인시 처인구 남사읍 한원로 112', totalHoles: 27, aliases: ['한원컨트리클럽'] },
  { id: 'golf-kr-taegwang', name: '태광CC', region: '경기 용인시', address: '경기도 용인시 기흥구 용구대로 2469번길 188', totalHoles: 27, aliases: ['태광컨트리클럽'] },
  { id: 'golf-kr-hansung', name: '한성CC', region: '경기 용인시', address: '경기도 용인시 기흥구 구교동로 151', totalHoles: 27, aliases: ['한성컨트리클럽'] },
  { id: 'golf-kr-southsprings', name: '사우스스프링스CC', region: '경기 이천시', address: '경기도 이천시 모가면 사실로 988', aliases: ['사우스스프링스'] },
  { id: 'golf-kr-blackstone-icheon', name: '블랙스톤 이천GC', region: '경기 이천시', address: '경기도 이천시 장호원읍 장여로 459-160', totalHoles: 27, aliases: ['블랙스톤이천'] },
  { id: 'golf-kr-wells', name: '웰링턴CC', region: '경기 이천시', address: '경기도 이천시 모가면 사실로 600', totalHoles: 27, aliases: ['웰링턴컨트리클럽'] },
  { id: 'golf-kr-ferrum', name: '페럼클럽', region: '경기 여주시', address: '경기도 여주시 점동면 점동로 295', aliases: ['페럼CC'] },
  { id: 'golf-kr-haesley', name: '해슬리 나인브릿지', region: '경기 여주시', address: '경기도 여주시 명품1로 76', aliases: ['나인브릿지', '해슬리'] },
  { id: 'golf-kr-shilla', name: '신라CC', region: '경기 여주시', address: '경기도 여주시 북내면 신라로 176', totalHoles: 27, aliases: ['신라컨트리클럽'] },
  { id: 'golf-kr-skyvalley', name: '스카이밸리CC', region: '경기 여주시', address: '경기도 여주시 북내면 여양2로 580', totalHoles: 36, aliases: ['스카이밸리'] },
  { id: 'golf-kr-solmoro', name: '솔모로CC', region: '경기 여주시', address: '경기도 여주시 가남읍 솔모로로 112', totalHoles: 36, aliases: ['솔모로'] },
  { id: 'golf-kr-seowon', name: '서원밸리CC', region: '경기 파주시', address: '경기도 파주시 광탄면 서원길 333', totalHoles: 27, aliases: ['서원밸리', '서원힐스'] },
  { id: 'golf-kr-bearsbest', name: '베어즈베스트 청라GC', region: '인천 서구', address: '인천광역시 서구 청라대로 316번길 121', totalHoles: 27, aliases: ['베어즈베스트', '청라GC'] },
  { id: 'golf-kr-jacknicklaus', name: '잭니클라우스GC 코리아', region: '인천 연수구', address: '인천광역시 연수구 아카데미로 209', aliases: ['잭니클라우스', '송도GC'] },
  { id: 'golf-kr-sky72', name: '클럽72 (구 스카이72)', region: '인천 중구', address: '인천광역시 중구 공항동로 424번길 186', totalHoles: 72, aliases: ['스카이72', '클럽72', '바다코스', '하늘코스'] },
  { id: 'golf-kr-gapyeong-benest', name: '가평 베네스트GC', region: '경기 가평군', address: '경기도 가평군 상면 대보간선로 536', totalHoles: 27, aliases: ['가평베네스트'] },
  { id: 'golf-kr-pristine', name: '프리스틴밸리GC', region: '경기 가평군', address: '경기도 가평군 설악면 미사리로 465', aliases: ['프리스틴밸리'] },
  { id: 'golf-kr-montvert', name: '몽베르CC', region: '경기 포천시', address: '경기도 포천시 영북면 산정호수로 529', totalHoles: 36, aliases: ['몽베르'] },
  { id: 'golf-kr-bearcreek-pocheon', name: '베어크리크 포천GC', region: '경기 포천시', address: '경기도 포천시 화현면 화동로 741', totalHoles: 36, aliases: ['베어크리크포천'] },

  // 대구 · 경북 · 영남권
  { id: 'golf-kr-daegucc', name: '대구CC', region: '경북 경산시', address: '경상북도 경산시 진량읍 선화길 46', totalHoles: 27, aliases: ['대구컨트리클럽'] },
  { id: 'golf-kr-palgong', name: '팔공CC', region: '대구 동구', address: '대구광역시 동구 팔공산로 185길 120', aliases: ['팔공컨트리클럽'] },
  { id: 'golf-kr-gunwicc', name: '군위 오펠GC (이지스카이)', region: '대구 군위군', address: '대구광역시 군위군 군위읍 경북대로 3541', aliases: ['군위CC', '이지스카이', '오펠GC'] },
  { id: 'golf-kr-calia', name: '칼라일 (구 세븐밸리CC)', region: '경북 칠곡군', address: '경상북도 칠곡군 왜관읍 봉계로 400', aliases: ['세븐밸리', '세븐밸리CC'] },
  { id: 'golf-kr-palyong', name: '파미힐스CC', region: '경북 칠곡군', address: '경상북도 칠곡군 왜관읍 칠곡대로 1170', totalHoles: 36, aliases: ['파미힐스'] },
  { id: 'golf-kr-gumicc', name: '구미CC', region: '경북 구미시', address: '경상북도 구미시 산동읍 인덕3길 321', totalHoles: 27, aliases: ['구미컨트리클럽'] },
  { id: 'golf-kr-seonsancc', name: '선산CC', region: '경북 구미시', address: '경상북도 구미시 산동읍 성수1길 255', aliases: ['선산컨트리클럽'] },
  { id: 'golf-kr-mcountry', name: '엠스클럽 의성', region: '경북 의성군', address: '경상북도 의성군 구천면 유산길 221', totalHoles: 27, aliases: ['엠스클럽', '의성CC'] },
  { id: 'golf-kr-gimcheon', name: '김천포도CC', region: '경북 김천시', address: '경상북도 김천시 구성면 남김천대로 2534', aliases: ['포도CC'] },
  { id: 'golf-kr-gyeongju-shilla', name: '경주 신라CC', region: '경북 경주시', address: '경상북도 경주시 보문로 182-18', totalHoles: 36, aliases: ['경주신라'] },
  { id: 'golf-kr-blueone-bomun', name: '블루원 디아너스CC', region: '경북 경주시', address: '경상북도 경주시 보불로 391', totalHoles: 27, aliases: ['디아너스', '블루원경주'] },
  { id: 'golf-kr-oceanhills-pohang', name: '오션힐스 포항CC', region: '경북 포항시', address: '경상북도 포항시 북구 송라면 보경로 455', totalHoles: 27, aliases: ['오션힐스포항'] },
  { id: 'golf-kr-oceanhills-yeongcheon', name: '오션힐스 영천CC', region: '경북 영천시', address: '경상북도 영천시 임고면 포은로 483', totalHoles: 27, aliases: ['오션힐스영천'] },
  { id: 'golf-kr-interburgo-gyeongsan', name: '인터불고 경산CC', region: '경북 경산시', address: '경상북도 경산시 삼성현로 580', totalHoles: 27, aliases: ['인터불고경산'] },
  { id: 'golf-kr-dongrae-benest', name: '동래 베네스트GC', region: '부산 금정구', address: '부산광역시 금정구 선동 399', aliases: ['동래베네스트'] },
  { id: 'golf-kr-busancc', name: '부산CC', region: '부산 금정구', address: '부산광역시 금정구 노포동 산 66', aliases: ['부산컨트리클럽'] },
  { id: 'golf-kr-asiad', name: '아시아드CC', region: '부산 기장군', address: '부산광역시 기장군 일광읍 차양길 26', totalHoles: 27, aliases: ['아시아드'] },
  { id: 'golf-kr-stonegate', name: '스톤게이트CC', region: '부산 기장군', address: '부산광역시 기장군 일광읍 달음산길 114', aliases: ['스톤게이트'] },
  { id: 'golf-kr-tongdo', name: '통도 파인이스트CC', region: '경남 양산시', address: '경상남도 양산시 하북면 통도사로 149', totalHoles: 36, aliases: ['통도CC', '파인이스트'] },
  { id: 'golf-kr-arami', name: '아라미르GC', region: '경남 창원시', address: '경상남도 창원시 진해구 두동 1800', totalHoles: 36, aliases: ['아라미르'] },
  { id: 'golf-kr-southcape', name: '사우스케이프 오너스클럽', region: '경남 남해군', address: '경상남도 남해군 창선면 흥선로 1545', aliases: ['사우스케이프'] },

  // 강원권
  { id: 'golf-kr-whistling', name: '휘슬링락CC', region: '강원 춘천시', address: '강원특별자치도 춘천시 남산면 충효로 850', totalHoles: 27, aliases: ['휘슬링락'] },
  { id: 'golf-kr-jade-palace', name: '제이드팰리스GC', region: '강원 춘천시', address: '강원특별자치도 춘천시 남산면 경춘로 295', aliases: ['제이드팰리스'] },
  { id: 'golf-kr-rainbowhills', name: '레인보우힐스CC', region: '충북 음성군', address: '충청북도 음성군 생극면 차곡리 산1', totalHoles: 27, aliases: ['레인보우힐스'] },
  { id: 'golf-kr-seowon-oakvalley', name: '오크밸리CC', region: '강원 원주시', address: '강원특별자치도 원주시 지정면 오크밸리1길 66', totalHoles: 54, aliases: ['오크밸리'] },
  { id: 'golf-kr-yongpyong', name: '용평 버치힐GC', region: '강원 평창군', address: '강원특별자치도 평창군 대관령면 올림픽로 715', aliases: ['버치힐', '용평GC'] },
  { id: 'golf-kr-seorak-plaza', name: '설악 썬밸리GC', region: '강원 고성군', address: '강원특별자치도 고성군 죽왕면 순포로 201', totalHoles: 27, aliases: ['설악썬밸리'] },
  { id: 'golf-kr-pinebeach', name: '설해원 (골든비치)', region: '강원 양양군', address: '강원특별자치도 양양군 손양면 공항로 230', totalHoles: 45, aliases: ['설해원', '골든비치'] },

  // 충청권
  { id: 'golf-kr-woojung', name: '우정힐스CC', region: '충남 천안시', address: '충청남도 천안시 동남구 목천읍 충절로 692', aliases: ['우정힐스'] },
  { id: 'golf-kr-cheongju-sejong', name: '세레니티CC (구 실크리버)', region: '충북 청주시', address: '충청북도 청주시 서원구 남이면 양촌3길 62', totalHoles: 27, aliases: ['세레니티', '실크리버'] },
  { id: 'golf-kr-kingzlock', name: '킹즈락CC', region: '충북 제천시', address: '충청북도 제천시 봉양읍 용두대로 40길 221', totalHoles: 27, aliases: ['킹즈락'] },
  { id: 'golf-kr-yuseong', name: '유성CC', region: '대전 유성구', address: '대전광역시 유성구 유성대로 654번길 123', aliases: ['유성컨트리클럽'] },
  { id: 'golf-kr-lotteskyhill-buyeo', name: '롯데스카이힐 부여CC', region: '충남 부여군', address: '충청남도 부여군 규암면 백제문로 400', aliases: ['스카이힐부여'] },

  // 호남 · 제주권
  { id: 'golf-kr-pinebeach-haenam', name: '파인비치 골프링크스', region: '전남 해남군', address: '전라남도 해남군 화원면 시아로 224', totalHoles: 27, aliases: ['파인비치'] },
  { id: 'golf-kr-goldlake', name: '골드레이크CC', region: '전남 나주시', address: '전라남도 나주시 남평읍 나주호로 442', totalHoles: 36, aliases: ['골드레이크'] },
  { id: 'golf-kr-mudeungsan', name: '무등산CC', region: '전남 화순군', address: '전라남도 화순군 화순읍 오성로 465', totalHoles: 27, aliases: ['무등산컨트리클럽'] },
  { id: 'golf-kr-gunsan', name: '군산CC', region: '전북 군산시', address: '전라북도 군산시 옥서면 남군산로 1685', totalHoles: 81, aliases: ['군산컨트리클럽'] },
  { id: 'golf-kr-ninebridges-jeju', name: '클럽 나인브릿지 제주', region: '제주 서귀포시', address: '제주특별자치도 서귀포시 안덕면 광평로 34-156', aliases: ['제주나인브릿지', '나인브릿지제주'] },
  { id: 'golf-kr-pinx', name: '핀크스GC', region: '제주 서귀포시', address: '제주특별자치도 서귀포시 안덕면 산록남로 863', totalHoles: 27, aliases: ['핀크스'] },
  { id: 'golf-kr-ora', name: '오라CC', region: '제주 제주시', address: '제주특별자치도 제주시 오라남로 130-16', totalHoles: 36, aliases: ['오라컨트리클럽'] },
  { id: 'golf-kr-teddyvalley', name: '테디밸리 골프&리조트', region: '제주 서귀포시', address: '제주특별자치도 서귀포시 안덕면 한창로 365', aliases: ['테디밸리'] },

  // =========================================================================
  // 🇯🇵 일본 전국 주요 일반골프장 (도쿄·간토 / 시즈오카·주부 / 간사이 / 홋카이도 / 규슈 / 오키나와)
  // =========================================================================
  // 간토 (도쿄 · 사이타마 · 가나가와 · 치바 · 이바라키 · 도치기)
  { id: 'golf-jp-kasumigaseki', name: '霞ヶ関カンツリー倶楽部', country: 'JP', region: '埼玉県 川越市', regionJa: '埼玉県 川越市', address: '埼玉県川越市笠幡3398', addressJa: '埼玉県川越市笠幡3398', totalHoles: 36, aliases: ['카스미가세키', '霞ヶ関CC', 'Kasumigaseki'] },
  { id: 'golf-jp-tokyogc', name: '東京ゴルフ倶楽部', country: 'JP', region: '埼玉県 狭山市', regionJa: '埼玉県 狭山市', address: '埼玉県狭山市柏原1984', addressJa: '埼玉県狭山市柏原1984', aliases: ['도쿄골프클럽', '東京GC', 'Tokyo Golf Club'] },
  { id: 'golf-jp-koganei', name: '小金井カントリー倶楽部', country: 'JP', region: '東京都 小平市', regionJa: '東京都 小平市', address: '東京都小平市御幸町331', addressJa: '東京都小平市御幸町331', aliases: ['고가네이CC', '小金井CC'] },
  { id: 'golf-jp-tokyo-yomiuri', name: '東京よみうりカントリークラブ', country: 'JP', region: '東京都 稲城市', regionJa: '東京都 稲城市', address: '東京都稲城市坂浜685', addressJa: '東京都稲城市坂浜685', aliases: ['요미우리CC', '東京よみうり'] },
  { id: 'golf-jp-hodogaya', name: '程ヶ谷カントリー倶楽部', country: 'JP', region: '神奈川県 横浜市', regionJa: '神奈川県 横浜市', address: '神奈川県横浜市旭区上川井町1324', addressJa: '神奈川県横浜市旭区上川井町1324', aliases: ['호도가야CC', '程ヶ谷CC'] },
  { id: 'golf-jp-abiko', name: '我孫子ゴルフ倶楽部', country: 'JP', region: '千葉県 我孫子市', regionJa: '千葉県 我孫子市', address: '千葉県我孫子市岡発戸1110', addressJa: '千葉県我孫子市岡発戸1110', aliases: ['아비코GC', '我孫子GC'] },
  { id: 'golf-jp-sodegaura', name: '袖ヶ浦カンツリークラブ', country: 'JP', region: '千葉県 千葉市', regionJa: '千葉県 千葉市', address: '千葉県千葉市緑区辺田町567', addressJa: '千葉県千葉市緑区辺田町567', totalHoles: 36, aliases: ['소데가우라CC', '袖ヶ浦CC'] },
  { id: 'golf-jp-caledonian', name: 'カレドニアン・ゴルフクラブ', country: 'JP', region: '千葉県 山武郡', regionJa: '千葉県 山武郡', address: '千葉県山武郡横芝光町長倉1658', addressJa: '千葉県山武郡横芝光町長倉1658', aliases: ['칼레도니안GC', 'カレドニアン'] },
  { id: 'golf-jp-oarai', name: '大洗ゴルフ倶楽部', country: 'JP', region: '茨城県 東茨城郡', regionJa: '茨城県 東茨城郡', address: '茨城県東茨城郡大洗町磯浜町8231-1', addressJa: '茨城県東茨城郡大洗町磯浜町8231-1', aliases: ['오아라이GC', '大洗GC'] },
  { id: 'golf-jp-shishido', name: '宍戸ヒルズカントリークラブ', country: 'JP', region: '茨城県 笠間市', regionJa: '茨城県 笠間市', address: '茨城県笠間市南小泉1340', addressJa: '茨城県笠間市南小泉1340', totalHoles: 36, aliases: ['시시도힐스CC', '宍戸ヒルズ'] },
  { id: 'golf-jp-nikko', name: '日光カンツリー倶楽部', country: 'JP', region: '栃木県 日光市', regionJa: '栃木県 日光市', address: '栃木県日光市所野2833', addressJa: '栃木県日光市所野2833', aliases: ['닛코CC', '日光CC'] },
  { id: 'golf-jp-taiheiyo-karuizawa', name: '軽井沢72ゴルフ', country: 'JP', region: '長野県 北佐久郡', regionJa: '長野県 北佐久郡', address: '長野県北佐久郡軽井沢町発地南軽井沢', addressJa: '長野県北佐久郡軽井沢町発地南軽井沢', totalHoles: 108, aliases: ['카루이자와72', '軽井沢72'] },

  // 주부 · 시즈오카 · 아이치 (후지산 · 나고야권)
  { id: 'golf-jp-kawana', name: '川奈ホテルゴルフコース (富士コース)', country: 'JP', region: '静岡県 伊東市', regionJa: '静岡県 伊東市', address: '静岡県伊東市川奈1459', addressJa: '静岡県伊東市川奈1459', totalHoles: 36, aliases: ['카와나GC', '川奈ホテル', 'Kawana'] },
  { id: 'golf-jp-taiheiyo-gotemba', name: '太平洋クラブ 御殿場コース', country: 'JP', region: '静岡県 御殿場市', regionJa: '静岡県 御殿場市', address: '静岡県御殿場市板妻941-1', addressJa: '静岡県御殿場市板妻941-1', aliases: ['다이헤이요 고텐바', '太平洋御殿場', 'Gotemba'] },
  { id: 'golf-jp-fujizakura', name: '富士桜カントリー倶楽部', country: 'JP', region: '山梨県 南都留郡', regionJa: '山梨県 南都留郡', address: '山梨県南都留郡富士河口湖町小立7187-4', addressJa: '山梨県南都留郡富士河口湖町小立7187-4', aliases: ['후지자쿠라CC', '富士桜CC'] },
  { id: 'golf-jp-nagoya-wago', name: '名古屋ゴルフ倶楽部 和合コース', country: 'JP', region: '愛知県 愛知郡', regionJa: '愛知県 愛知郡', address: '愛知県愛知郡東郷町大字和合字ドンドロ35-1', addressJa: '愛知県愛知郡東郷町大字和合字ドンドロ35-1', aliases: ['나고야GC 와고', '名古屋GC', '和合'] },
  { id: 'golf-jp-miyoshi', name: '三好カントリー倶楽部', country: 'JP', region: '愛知県 みよし市', regionJa: '愛知県 みよし市', address: '愛知県みよし市黒笹町三ヶ峯1271', addressJa: '愛知県みよし市黒笹町三ヶ峯1271', totalHoles: 36, aliases: ['미요시CC', '三好CC'] },

  // 간사이 (오사카 · 효고 · 교토 · 나라 · 시가)
  { id: 'golf-jp-hirono', name: '廣野ゴルフ倶楽部', country: 'JP', region: '兵庫県 三木市', regionJa: '兵庫県 三木市', address: '兵庫県三木市志染町広野7-3', addressJa: '兵庫県三木市志染町広野7-3', aliases: ['히로노GC', '廣野GC', 'Hirono'] },
  { id: 'golf-jp-ono', name: '小野ゴルフ倶楽部', country: 'JP', region: '兵庫県 小野市', regionJa: '兵庫県 小野市', address: '兵庫県小野市来住町1225', addressJa: '兵庫県小野市来住町1225', aliases: ['오노GC', '小野GC'] },
  { id: 'golf-jp-yokawa', name: 'よかわカントリークラブ', country: 'JP', region: '兵庫県 三木市', regionJa: '兵庫県 三木市', address: '兵庫県三木市吉川町米田165', addressJa: '兵庫県三木市吉川町米田165', totalHoles: 27, aliases: ['요카와CC', 'よかわCC'] },
  { id: 'golf-jp-ibaraki', name: '茨木カンツリー倶楽部', country: 'JP', region: '大阪府 茨木市', regionJa: '大阪府 茨木市', address: '大阪府茨木市大字中穂積25', addressJa: '大阪府茨木市大字中穂積25', totalHoles: 36, aliases: ['이바라키CC', '茨木CC'] },
  { id: 'golf-jp-izumigaoka', name: '泉ヶ丘カントリークラブ', country: 'JP', region: '大阪府 堺市', regionJa: '大阪府 堺市', address: '大阪府堺市南区豊田2990-226', addressJa: '大阪府堺市南区豊田2990-226', totalHoles: 27, aliases: ['이즈미가오카CC', '泉ヶ丘CC'] },
  { id: 'golf-jp-kyoto-kamigamo', name: '京都ゴルフ倶楽部 (上賀茂)', country: 'JP', region: '京都府 京都市', regionJa: '京都府 京都市', address: '京都府京都市北区上賀茂本山', addressJa: '京都府京都市北区上賀茂本山', totalHoles: 36, aliases: ['교토GC', '京都GC'] },
  { id: 'golf-jp-nara-kokusai', name: '奈良国際ゴルフ倶楽部', country: 'JP', region: '奈良県 奈良市', regionJa: '奈良県 奈良市', address: '奈良県奈良市宝来町1164', addressJa: '奈良県奈良市宝来町1164', aliases: ['나라국제GC', '奈良国際GC'] },
  { id: 'golf-jp-biwako', name: '琵琶湖カントリー倶楽部', country: 'JP', region: '滋賀県 栗東市', regionJa: '滋賀県 栗東市', address: '滋賀県栗東市御園513', addressJa: '滋賀県栗東市御園513', totalHoles: 27, aliases: ['비와코CC', '琵琶湖CC'] },

  // 홋카이도 (삿포로 · 치토세 · 오타루)
  { id: 'golf-jp-sapporo-wattsu', name: '札幌ゴルフ倶楽部 輪厚コース', country: 'JP', region: '北海道 北広島市', regionJa: '北海道 北広島市', address: '北海道北広島市輪厚77', addressJa: '北海道北広島市輪厚77', aliases: ['삿포로GC 왓쓰', '札幌GC 輪厚', 'Sapporo GC'] },
  { id: 'golf-jp-otaru', name: '小樽カントリー倶楽部', country: 'JP', region: '北海道 小樽市', regionJa: '北海道 小樽市', address: '北海道小樽市銭函3丁目73', addressJa: '北海道小樽市銭函3丁目73', totalHoles: 27, aliases: ['오타루CC', '小樽CC'] },
  { id: 'golf-jp-hokkaido-classic', name: '北海道クラシックゴルフクラブ', country: 'JP', region: '北海道 勇払郡', regionJa: '北海道 勇払郡', address: '北海道勇払郡安平町早来富岡406', addressJa: '北海道勇払郡安平町早来富岡406', aliases: ['홋카이도 클래식GC', '北海道クラシック'] },
  { id: 'golf-jp-rusutsu', name: 'ルスツリゾートゴルフ72', country: 'JP', region: '北海道 虻田郡', regionJa: '北海道 虻田郡', address: '北海道虻田郡留寿都村字泉川13', addressJa: '北海道虻田郡留寿都村字泉川13', totalHoles: 72, aliases: ['루스츠 골프', 'ルスツ'] },

  // 규슈 · 오키나와 (후쿠오카 · 미야자키 · 가고시마 · 오키나와)
  { id: 'golf-jp-koga', name: '古賀ゴルフ・クラブ', country: 'JP', region: '福岡県 古賀市', regionJa: '福岡県 古賀市', address: '福岡県古賀市鹿部1310-1', addressJa: '福岡県古賀市鹿部1310-1', aliases: ['코가GC', '古賀GC', 'Koga'] },
  { id: 'golf-jp-keya', name: '芥屋ゴルフ倶楽部', country: 'JP', region: '福岡県 糸島市', regionJa: '福岡県 糸島市', address: '福岡県糸島市志摩芥屋1-1', addressJa: '福岡県糸島市志摩芥屋1-1', aliases: ['케야GC', '芥屋GC'] },
  { id: 'golf-jp-fukuoka-wajiro', name: '福岡カンツリー倶楽部 和白コース', country: 'JP', region: '福岡県 福岡市', regionJa: '福岡県 福岡市', address: '福岡県福岡市東区大字上和白1318-1', addressJa: '福岡県福岡市東区大字上和白1318-1', aliases: ['후쿠오카CC 와지로', '福岡CC'] },
  { id: 'golf-jp-phoenix', name: 'フェニックスカントリークラブ', country: 'JP', region: '宮崎県 宮崎市', regionJa: '宮崎県 宮崎市', address: '宮崎県宮崎市大字塩路字浜山3083', addressJa: '宮崎県宮崎市大字塩路字浜山3083', totalHoles: 27, aliases: ['피닉스CC', 'フェニックスCC', 'Phoenix'] },
  { id: 'golf-jp-ibusuki', name: 'いぶすきゴルフクラブ', country: 'JP', region: '鹿児島県 指宿市', regionJa: '鹿児島県 指宿市', address: '鹿児島県指宿市開聞川尻6660', addressJa: '鹿児島県指宿市開聞川尻6660', aliases: ['이부스키GC', 'いぶすきGC'] },
  { id: 'golf-jp-ryukyu', name: '琉球ゴルフ倶楽部', country: 'JP', region: '沖縄県 南城市', regionJa: '沖縄県 南城市', address: '沖縄県南城市玉城字親慶原1', addressJa: '沖縄県南城市玉城字親慶原1', totalHoles: 27, aliases: ['류큐GC', '琉球GC', 'Okinawa'] },
  { id: 'golf-jp-kanucha', name: 'カヌチャゴルフコース', country: 'JP', region: '沖縄県 名護市', regionJa: '沖縄県 名護市', address: '沖縄県名護市字安部156-2', addressJa: '沖縄県名護市字安部156-2', aliases: ['카누차GC', 'カヌチャ'] },
];

export const REGULAR_GOLF_COURSES: Course[] = REGULAR_GOLF_SEEDS.map((s) => {
  const holes = s.totalHoles || 18;
  const isJp = s.country === 'JP';
  return {
    id: s.id,
    name: s.name,
    country: s.country || 'KR',
    region: s.region,
    regionJa: s.regionJa,
    address: s.address,
    addressJa: s.addressJa,
    aliases: s.aliases,
    sportType: 'GOLF',
    totalCourses: Math.round(holes / 9),
    totalHoles: holes,
    isVerified: true,
    description: isJp
      ? `${s.region} · 全${holes}ホール 正規ゴルフ場 (OUT 1~9 / IN 10~18 · Par 72)`
      : `${s.region} · 총 ${holes}홀 정규 골프장 (OUT 1~9 / IN 10~18 · Par 72)`,
    holesMetadata: generateGolfHoles(holes),
  };
});
