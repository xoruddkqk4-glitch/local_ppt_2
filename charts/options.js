window.PptCharts = {
  // 기본 (3 charts + 2 table layouts = 5)
  column: { name: "세로 막대 차트", description: "범주별 수치를 세로 막대로 비교합니다.", group: "basic" },
  bar: { name: "가로 막대 차트", description: "항목 이름이 길거나 순위를 비교할 때 적합합니다.", group: "basic" },
  pie: { name: "파이 차트", description: "부채꼴 파이 조각으로 전체 대비 각 항목의 비중을 비교합니다.", group: "basic" },

  // 1. 얼마나 했어 (목표 달성·진행 현황, 8종)
  semiGauge: { name: "반원 게이지", description: "미달·보통·달성 구간 위에 현재 위치를 바늘로 표시합니다.", group: "progress" },
  bulletChart: { name: "불릿 차트", description: "실적 막대, 평가 구간 띠, 목표선, 이전 실적 마커를 함께 표시합니다.", group: "progress" },
  concentricRings: { name: "겹친 링", description: "여러 목표를 동심원 링으로 겹쳐 100% 기준 초과 여부까지 표현합니다.", group: "progress" },
  stepChart: { name: "계단 그림", description: "누적 실적 계단 막대와 목표 계단선을 겹쳐 과부족을 보여줍니다.", group: "progress" },
  milestoneBar: { name: "이정표 막대", description: "가로 진행 막대 위 돌파 지점마다 깃발과 날짜를 표기합니다.", group: "progress" },
  batteryChart: { name: "배터리", description: "담당자·항목별 달성률을 정렬된 배터리와 세부 메모로 표시합니다.", group: "progress" },
  waffleChart: { name: "와플 차트", description: "10×10(100칸) 격자로 달성량·부족분·가정 시나리오를 표현합니다.", group: "progress" },
  thermometerChart: { name: "온도계", description: "상단 목표 대비 확정 실적의 차오름과 남은 금액을 표기합니다.", group: "progress" },

  // 2. 언제부터·누가 (시계열 추이·대상 비교, 8종)
  line: { name: "꺾은선 그래프", description: "기간별 추이와 급변 시점 이후 구간을 강조합니다. (간편 수치 지원)", group: "trend" },
  area: { name: "영역 그래프", description: "채워진 영역과 목표선 분기 지점·격차 수치를 표시합니다. (간편 수치 지원)", group: "trend" },
  divergingBar: { name: "편차 막대", description: "목표 기준선 중심으로 초과(위)·미달(아래)을 대비합니다.", group: "trend" },
  groupedBar: { name: "묶은 막대", description: "비교 대상 막대를 나란히 배치해 기간·항목 차이를 비교합니다.", group: "trend" },
  slopeChart: { name: "기울기 그래프", description: "이전·현재를 선으로 연결하고 하락 항목만 강조색으로 구분합니다.", group: "trend" },
  dumbbellChart: { name: "덤벨 차트", description: "목표(빈 점)와 실적(찬 점)을 이어 달성 여부와 차이를 표기합니다.", group: "trend" },
  scatterPlot: { name: "산점도", description: "X·Y 분포 위에 추세선과 이상치 강조 라벨을 표시합니다.", group: "trend" },
  funnelChart: { name: "깔때기 차트", description: "단계별 잔존량과 전환율을 보여주고 최대 이탈 단계를 강조합니다.", group: "trend" },

  // 3. 안을 쪼개 보면 (구성 비중·분포·원인 분석, 8종)
  donut: { name: "도넛 차트", description: "중앙 합계와 우측 금액·비중 표를 함께 배치합니다. (간편 수치 지원)", group: "breakdown" },
  stacked100Bar: { name: "100% 누적 막대", description: "막대 길이를 100%로 통일해 내부 구성 비율 변화를 비교합니다.", group: "breakdown" },
  smallMultiples: { name: "스몰 멀티플", description: "동일 축 눈금의 작은 그래프를 나란히 배치해 공정 비교합니다.", group: "breakdown" },
  butterflyChart: { name: "나비 차트", description: "중앙 항목명 좌우로 이전·현재 막대를 대칭 배치합니다.", group: "breakdown" },
  pictogramChart: { name: "픽토그램", description: "아이콘 개수와 점선 빈 아이콘으로 달성·미달을 직관 표현합니다.", group: "breakdown" },
  paretoChart: { name: "파레토 차트", description: "내림차순 막대와 누적 비율(%) 꺾은선으로 핵심 원인을 찾습니다.", group: "breakdown" },
  histogramChart: { name: "히스토그램", description: "간격 없이 붙은 막대로 연속 수치 구간의 빈도 분포를 보여줍니다.", group: "breakdown" },
  waterfallChart: { name: "폭포 차트", description: "시작값에서 증가·감소 계단을 거쳐 최종 결과까지 요약합니다.", group: "breakdown" }
};
