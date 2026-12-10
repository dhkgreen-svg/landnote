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
  totalHoles?: number;
  aliases?: string[];
}

const REGULAR_GOLF_SEEDS: GolfSeed[] = [
  // 스크린골프 플랫폼
  { id: 'golf-screen-golfzon', name: '스크린골프 (골프존·투비전)', region: '전국 스크린 매장', address: '전국 골프존 가맹점', aliases: ['골프존', '스크린', '투비전'] },
  { id: 'golf-screen-kakaovx', name: '스크린골프 (카카오VX·프렌즈)', region: '전국 스크린 매장', address: '전국 프렌즈 스크린 매장', aliases: ['카카오VX', '프렌즈스크린', '카카오스크린'] },
  { id: 'golf-screen-sggolf', name: '스크린골프 (SG골프)', region: '전국 스크린 매장', address: '전국 SG골프 매장', aliases: ['SG골프', '에스지골프'] },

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
];

export const REGULAR_GOLF_COURSES: Course[] = REGULAR_GOLF_SEEDS.map((s) => {
  const holes = s.totalHoles || 18;
  return {
    id: s.id,
    name: s.name,
    region: s.region,
    address: s.address,
    aliases: s.aliases,
    sportType: 'GOLF',
    totalCourses: Math.round(holes / 9),
    totalHoles: holes,
    isVerified: true,
    description: `${s.region} · 총 ${holes}홀 정규 골프장 (OUT 1~9 / IN 10~18 · Par 72)`,
    holesMetadata: generateGolfHoles(holes),
  };
});
