(function (root) {
  "use strict";

  const DEFAULT_SAMPLES = {
    flowchart: `[시작] 고객 문의 접수
-> (작업) 문의 유형 자동 분류
-> <판단> 기술 지원 필요?
--예--> (작업) 엔지니어 배정 및 분석
--아니오--> (작업) 일반 상담 답변 작성
엔지니어 배정 및 분석 -> <판단> 1차 해결 완료?
--예--> (작업) 해결 결과 안내
--아니오--> (작업) 개발팀 에스컬레이션 -> 해결 결과 안내
일반 상담 답변 작성 -> 해결 결과 안내
-> [끝] 만족도 설문 및 종료`,

    mindmapSvg: `신제품 출시 전략
- 시장 조사
  - 경쟁사 벤치마킹
  - 타겟 페르소나 정의
  - 가격 민감도 분석
- 제품 기획
  - 핵심 기능 명세
  - UX 프로토타입
  - 베타 테스트 운영
- 마케팅 전략
  - 사전 예약 캠페인
  - 인플루언서 협업
- 세일즈 채널
  - B2B 파트너십
  - 공식 온라인 스토어
- 고객 지원
  - 온보딩 가이드
  - 실시간 챗봇 구축`,

    swimlane: `[고객] 주문서 작성 -> [영업팀] 견적 및 재고 확인 -> [물류팀] 상품 피킹·포장 -> [배송팀] 택배 발송 -> [고객] 상품 수령 확인
[영업팀] 견적 및 재고 확인 -> [재무팀] 결제 승인 처리 -> [물류팀] 상품 피킹·포장`,

    gantt: `오늘: 2026-04-15
요구사항 정의 | 2026-04-01 | 2026-04-10 | 100%
UI/UX 디자인 | 2026-04-08 | 2026-04-20 | 75%
프론트엔드 개발 | 2026-04-15 | 2026-05-05 | 30%
백엔드 API 구축 | 2026-04-13 | 2026-05-02 | 40%
통합 QA 테스트 | 2026-05-03 | 2026-05-14 | 0%
정식 배포 및 안정화 | 2026-05-15 | 2026-05-20 | 0%`,

    quadrant: `X축: 급한 정도 (긴급도)
Y축: 중요한 정도 (중요도)
사분면: 지금 하기 | 계획하기 | 맡기기 | 버리기
장애 긴급 복구 | 90 | 92
핵심 고객 제안서 마감 | 80 | 82
분기 로드맵 수립 | 26 | 86
팀 역량 교육 설계 | 20 | 70
단순 일정 조율 | 82 | 28
정기 회의록 취합 | 68 | 20
불필요한 참조 메일 | 18 | 16
중복 리포트 작업 | 32 | 26`,

    fishbone: `문제: 고객 이탈률 증가
- 제품 품질: 초기 버그 빈발, 느린 로딩 속도, 모바일 화면 오류
- 고객 지원: 초기 응답 지연, 셀프 해결 가이드 부족
- 가격 정책: 경쟁사 대비 높은 단가, 복잡한 요금제
- 온보딩: 첫 설정 장벽, 튜토리얼 부재
- 마케팅: 과장된 기대치, 핵심 타겟 불일치`,

    treemap: `클라우드 인프라 | 38
인건비 및 R&D | 27
퍼포먼스 마케팅 | 15
보안·컴플라이언스 | 9
고객 지원 운영 | 6
기타 운영비 | 5`,

    sankey: `단위: 억원
제품 매출 -> 총수익 | 120
구독 매출 -> 총수익 | 80
컨설팅 매출 -> 총수익 | 40
총수익 -> R&D 투자 | 85
총수익 -> 영업·마케팅 | 65
총수익 -> 운영비 | 45
총수익 -> 순이익 | 45`
  };

  const SYNTAX_HINTS = {
    flowchart: "[시작/끝] 둥근상자, (작업) 네모, <판단> 마름모 · 분기는 --예--> / --아니오--> 로 연결하세요.",
    mindmapSvg: "첫 줄은 핵심 주제, '- '는 큰 갈래(4~6개), 들여쓰기 '  - '는 세부 항목(2~3개)입니다.",
    swimlane: "[담당자] 단계명 -> [담당자] 다음 단계명 형식으로 줄마다 흐름을 입력하세요.",
    gantt: "오늘: YYYY-MM-DD (선택) / 할 일 | 시작일 | 종료일 | 진행률(%) 형식으로 입력하세요.",
    quadrant: "사분면: 우상 | 좌상 | 우하 | 좌하 / 할 일 | 긴급도(0~100) | 중요도(0~100) 형식입니다.",
    fishbone: "문제: 해결할 문제 / - 큰 원인: 세부 원인1, 세부 원인2 형식으로 입력하세요.",
    treemap: "항목 이름 | 비중(숫자) 형식으로 한 줄에 하나씩 입력하면 비율(%)이 자동 계산됩니다.",
    sankey: "단위: 억원 (선택) / 출발 노드 -> 도착 노드 | 금액 형식으로 흐름을 입력하세요."
  };

  function getDefaultText(type) {
    return DEFAULT_SAMPLES[type] || DEFAULT_SAMPLES.flowchart;
  }

  function getSyntaxHint(type) {
    return SYNTAX_HINTS[type] || "";
  }

  function cleanLines(rawText) {
    return String(rawText || "")
      .replace(/\r\n/g, "\n")
      .split("\n")
      .filter((line) => {
        const t = line.trim();
        return t.length > 0 && !t.startsWith("#") && !t.startsWith("//");
      });
  }

  function parseNodeToken(rawToken) {
    let text = String(rawToken || "").trim();
    if (!text) return null;

    let kind = "process";
    const bracket = text.match(/^\[(.+)\]$/);
    const angle = text.match(/^<(.+)>$/);
    const paren = text.match(/^\((.+)\)$/);
    const brace = text.match(/^\{(.+)\}$/);

    if (bracket) {
      text = bracket[1].trim();
      kind = /(끝|종료|완료|end|finish|done)/i.test(text) ? "end" : "start";
    } else if (angle || brace) {
      text = (angle ? angle[1] : brace[1]).trim();
      kind = "decision";
    } else if (paren) {
      text = paren[1].trim();
      kind = "process";
    }

    const prefixMatch = text.match(/^(시작|끝|종료|작업|단계|판단|분기|조건|start|end|process|decision)\s*[:：]\s*(.+)$/i);
    if (prefixMatch) {
      const p = prefixMatch[1].toLowerCase();
      text = prefixMatch[2].trim();
      if (p === "시작" || p === "start") kind = "start";
      else if (p === "끝" || p === "종료" || p === "end") kind = "end";
      else if (p === "판단" || p === "분기" || p === "조건" || p === "decision") kind = "decision";
      else if (kind === "process") kind = "process";
    } else if (kind === "process") {
      const bareTag = text.match(/^(시작|끝|종료|작업|판단)\s+(.+)$/);
      if (bareTag && (bracket || angle || paren || brace)) {
        text = bareTag[2].trim();
      }
    }

    // Strip leading tag word when bracketed like [시작] 고객 문의 접수
    if (!bracket && !angle && !paren && !brace) {
      const leading = text.match(/^(\[[^\]]+\]|<[^>]+>|\([^)]+\)|\{[^}]+\})\s*(.+)$/);
      if (leading) {
        const tag = leading[1];
        const rest = leading[2].trim();
        if (/^\[/.test(tag)) {
          kind = /(끝|종료|완료|end|finish)/i.test(tag) ? "end" : "start";
        } else if (/^[<{]/.test(tag)) {
          kind = "decision";
        } else {
          kind = "process";
        }
        text = rest;
      }
    }

    const label = text.trim();
    if (!label) return null;
    return { label, kind };
  }

  function tokenizeFlowLine(line) {
    // Splits by either --label--> or -> while keeping label info
    const regex = /--\s*([^->]+?)\s*-->|-->|->|=>/g;
    const segments = [];
    const arrows = [];
    let lastIndex = 0;
    let m;
    while ((m = regex.exec(line)) !== null) {
      segments.push(line.slice(lastIndex, m.index).trim());
      arrows.push((m[1] || "").trim());
      lastIndex = regex.lastIndex;
    }
    segments.push(line.slice(lastIndex).trim());
    return { segments, arrows };
  }

  function parseFlowchart(rawText) {
    const lines = cleanLines(rawText);
    const effective = lines.length ? lines : cleanLines(DEFAULT_SAMPLES.flowchart);

    const nodes = [];
    const nodeByLabel = new Map();
    const edges = [];
    const edgeKeys = new Set();

    let lastNodeId = null;
    let lastDecisionId = null;
    let pendingContinuationFromDecision = false;

    function getOrCreateNode(rawTok) {
      const parsed = parseNodeToken(rawTok);
      if (!parsed) return null;
      const key = parsed.label.replace(/\s+/g, " ").trim();
      if (nodeByLabel.has(key)) {
        const existing = nodeByLabel.get(key);
        if (existing.kind === "process" && parsed.kind !== "process") {
          existing.kind = parsed.kind;
        }
        return existing;
      }
      const node = {
        id: `n${nodes.length + 1}`,
        label: key,
        kind: parsed.kind
      };
      nodes.push(node);
      nodeByLabel.set(key, node);
      return node;
    }

    function addEdge(fromNode, toNode, label) {
      if (!fromNode || !toNode || fromNode.id === toNode.id) return;
      const lbl = String(label || "").trim();
      const key = `${fromNode.id}=>${toNode.id}:${lbl}`;
      if (edgeKeys.has(key)) return;
      edgeKeys.add(key);
      edges.push({ from: fromNode.id, to: toNode.id, label: lbl });
    }

    effective.forEach((rawLine) => {
      const line = rawLine.trim();
      const { segments, arrows } = tokenizeFlowLine(line);
      if (arrows.length === 0) {
        const lone = getOrCreateNode(line);
        if (lone) {
          lastNodeId = lone.id;
          if (lone.kind === "decision") {
            lastDecisionId = lone.id;
            pendingContinuationFromDecision = true;
          }
        }
        return;
      }

      // Check if line starts with an arrow (continuation line)
      let prevNode = null;
      const startsWithArrow = segments[0] === "";
      if (startsWithArrow) {
        const arrowLabel = arrows[0] || "";
        const isBranchLabel = /^(예|아니오|yes|no|y|n|성공|실패|참|거짓)/i.test(arrowLabel);
        if (isBranchLabel && lastDecisionId) {
          prevNode = nodes.find((n) => n.id === lastDecisionId) || null;
          pendingContinuationFromDecision = true;
        } else if (lastNodeId) {
          prevNode = nodes.find((n) => n.id === lastNodeId) || null;
          pendingContinuationFromDecision = false;
        }
        if (prevNode) {
          for (let i = 1; i < segments.length; i += 1) {
            const nextNode = getOrCreateNode(segments[i]);
            if (nextNode) {
              addEdge(prevNode, nextNode, arrows[i - 1]);
              prevNode = nextNode;
              lastNodeId = nextNode.id;
              if (nextNode.kind === "decision") {
                lastDecisionId = nextNode.id;
              }
            }
          }
          if (!isBranchLabel) pendingContinuationFromDecision = false;
          return;
        }
      }

      for (let i = 0; i < segments.length; i += 1) {
        const seg = segments[i];
        if (!seg) continue;
        const curr = getOrCreateNode(seg);
        if (!curr) continue;
        if (prevNode && i > 0) {
          addEdge(prevNode, curr, arrows[i - 1]);
        }
        prevNode = curr;
        lastNodeId = curr.id;
        if (curr.kind === "decision") {
          lastDecisionId = curr.id;
        }
      }
      void pendingContinuationFromDecision;
    });

    if (nodes.length === 0) {
      return parseFlowchart(DEFAULT_SAMPLES.flowchart);
    }

    // Ensure sequential edges if user wrote disconnected single lines
    if (edges.length === 0 && nodes.length > 1) {
      for (let i = 0; i < nodes.length - 1; i += 1) {
        edges.push({ from: nodes[i].id, to: nodes[i + 1].id, label: "" });
      }
    }

    return { nodes, edges };
  }

  function parseMindmap(rawText) {
    const lines = cleanLines(rawText);
    const effective = lines.length ? lines : cleanLines(DEFAULT_SAMPLES.mindmapSvg);

    let center = "";
    const branches = [];
    let currentBranch = null;

    effective.forEach((rawLine) => {
      const indentMatch = rawLine.match(/^(\s*)/);
      const indent = indentMatch ? indentMatch[1].replace(/\t/g, "  ").length : 0;
      const trimmed = rawLine.trim();

      const bulletMatch = trimmed.match(/^[-*•·+]\s*(.+)$/);
      const content = bulletMatch ? bulletMatch[1].trim() : trimmed;

      // Support "중심:" header
      const centerMatch = content.match(/^(주제|중심|핵심)\s*[:：]\s*(.+)$/);
      if (centerMatch && !center) {
        center = centerMatch[2].trim();
        return;
      }

      if (!center && !bulletMatch && indent === 0) {
        center = content;
        return;
      }

      // Support "큰 갈래: 세부1, 세부2, 세부3"
      const inlineMatch = content.match(/^([^:：]+)\s*[:：]\s*(.+)$/);
      if (inlineMatch && indent <= 1) {
        const b = {
          label: inlineMatch[1].trim(),
          items: inlineMatch[2]
            .split(/[,，|\/]+/)
            .map((s) => s.trim())
            .filter(Boolean)
        };
        branches.push(b);
        currentBranch = b;
        return;
      }

      if (indent >= 2 || (bulletMatch && rawLine.startsWith("  "))) {
        if (!currentBranch) {
          currentBranch = { label: "핵심 영역", items: [] };
          branches.push(currentBranch);
        }
        currentBranch.items.push(content);
      } else {
        const b = { label: content, items: [] };
        branches.push(b);
        currentBranch = b;
      }
    });

    if (!center) {
      center = branches.length ? branches[0].label : "핵심 주제";
      if (branches.length > 1) branches.shift();
    }
    if (branches.length === 0) {
      return parseMindmap(DEFAULT_SAMPLES.mindmapSvg);
    }

    return {
      center,
      branches: branches.slice(0, 8)
    };
  }

  function parseSwimlaneStep(token, fallbackLane) {
    const t = String(token || "").trim();
    if (!t) return null;
    const bracket = t.match(/^\[([^\]]+)\]\s*(.+)$/);
    if (bracket) {
      return { lane: bracket[1].trim(), label: bracket[2].trim() };
    }
    const colon = t.match(/^([^:：]+)\s*[:：]\s*(.+)$/);
    if (colon) {
      return { lane: colon[1].trim(), label: colon[2].trim() };
    }
    return { lane: fallbackLane || "담당자", label: t };
  }

  function parseSwimlane(rawText) {
    const lines = cleanLines(rawText);
    const effective = lines.length ? lines : cleanLines(DEFAULT_SAMPLES.swimlane);

    const lanes = [];
    const laneSet = new Set();
    const steps = [];
    const stepByKey = new Map();
    const edges = [];
    const edgeKeys = new Set();

    function ensureLane(laneName) {
      const name = String(laneName || "담당자").trim();
      if (!laneSet.has(name)) {
        laneSet.add(name);
        lanes.push(name);
      }
      return name;
    }

    function getOrCreateStep(lane, label) {
      const cleanLane = ensureLane(lane);
      const cleanLabel = String(label || "").trim();
      if (!cleanLabel) return null;
      const key = `${cleanLane}::${cleanLabel}`;
      if (stepByKey.has(key)) return stepByKey.get(key);
      const step = {
        id: `s${steps.length + 1}`,
        lane: cleanLane,
        label: cleanLabel,
        col: 0
      };
      steps.push(step);
      stepByKey.set(key, step);
      return step;
    }

    let currentLane = "담당자";
    effective.forEach((line) => {
      const { segments, arrows } = tokenizeFlowLine(line);
      let prev = null;
      segments.forEach((seg, idx) => {
        if (!seg) return;
        const parsed = parseSwimlaneStep(seg, currentLane);
        if (!parsed) return;
        currentLane = parsed.lane;
        const step = getOrCreateStep(parsed.lane, parsed.label);
        if (!step) return;
        if (prev && prev.id !== step.id) {
          const lbl = arrows[idx - 1] || "";
          const ek = `${prev.id}->${step.id}:${lbl}`;
          if (!edgeKeys.has(ek)) {
            edgeKeys.add(ek);
            edges.push({ from: prev.id, to: step.id, label: lbl });
          }
        }
        prev = step;
      });
    });

    if (steps.length === 0) {
      return parseSwimlane(DEFAULT_SAMPLES.swimlane);
    }

    // Topological column assignment (longest path)
    const inDeg = new Map();
    const adj = new Map();
    steps.forEach((s) => {
      inDeg.set(s.id, 0);
      adj.set(s.id, []);
    });
    edges.forEach((e) => {
      adj.get(e.from).push(e.to);
      inDeg.set(e.to, (inDeg.get(e.to) || 0) + 1);
    });

    const stepById = new Map(steps.map((s) => [s.id, s]));
    const queue = steps.filter((s) => inDeg.get(s.id) === 0).map((s) => s.id);
    const visited = new Set();
    while (queue.length > 0) {
      const id = queue.shift();
      visited.add(id);
      const u = stepById.get(id);
      (adj.get(id) || []).forEach((vId) => {
        const v = stepById.get(vId);
        if (v.col < u.col + 1) v.col = u.col + 1;
        inDeg.set(vId, inDeg.get(vId) - 1);
        if (inDeg.get(vId) === 0) queue.push(vId);
      });
    }

    // Handle cycles gracefully
    let fallbackCol = 0;
    steps.forEach((s) => {
      if (!visited.has(s.id)) {
        s.col = fallbackCol;
        fallbackCol += 1;
      }
    });

    return { lanes, steps, edges };
  }

  function parseDateValue(str, refYear) {
    const t = String(str || "").trim();
    if (!t) return null;
    const full = t.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/);
    if (full) {
      const d = new Date(Date.UTC(Number(full[1]), Number(full[2]) - 1, Number(full[3])));
      return Number.isNaN(d.getTime()) ? null : d;
    }
    const md = t.match(/^(\d{1,2})[-./](\d{1,2})$/);
    if (md) {
      const y = refYear || new Date().getFullYear();
      const d = new Date(Date.UTC(y, Number(md[1]) - 1, Number(md[2])));
      return Number.isNaN(d.getTime()) ? null : d;
    }
    const w = t.match(/^[Ww](\d{1,2})$|^(\d{1,2})\s*주차$/);
    if (w) {
      const wk = Math.max(1, Number(w[1] || w[2]));
      const base = new Date(Date.UTC(refYear || 2026, 3, 1));
      base.setUTCDate(base.getUTCDate() + (wk - 1) * 7);
      return base;
    }
    return null;
  }

  function parseGantt(rawText) {
    const lines = cleanLines(rawText);
    const effective = lines.length ? lines : cleanLines(DEFAULT_SAMPLES.gantt);

    let today = null;
    const tasks = [];
    let refYear = new Date().getFullYear();

    // First pass for explicit today/reference year
    effective.forEach((line) => {
      const todayMatch = line.match(/^(오늘|기준일|today)\s*[:：]\s*(.+)$/i);
      if (todayMatch) {
        const d = parseDateValue(todayMatch[2].trim(), refYear);
        if (d) {
          today = d;
          refYear = d.getUTCFullYear();
        }
      }
    });

    effective.forEach((line) => {
      if (/^(오늘|기준일|today)\s*[:：]/i.test(line)) return;
      const parts = line.split(/[|,，\t]+/).map((s) => s.trim()).filter(Boolean);
      if (parts.length < 2) return;
      const name = parts[0];
      let start = parseDateValue(parts[1], refYear);
      let end = parts[2] ? parseDateValue(parts[2], refYear) : null;
      if (start && !end && parts[1]) {
        const rangeSplit = parts[1].split(/\s*~\s*/);
        if (rangeSplit.length === 2) {
          start = parseDateValue(rangeSplit[0], refYear);
          end = parseDateValue(rangeSplit[1], refYear);
        }
      }
      if (!start) return;
      if (!end) {
        end = new Date(start.getTime());
        end.setUTCDate(end.getUTCDate() + 6);
      }
      if (end < start) {
        const tmp = start;
        start = end;
        end = tmp;
      }
      refYear = start.getUTCFullYear();

      let progress = null;
      const progToken = parts.length >= 4 ? parts[3] : (parts[2] && /%$/.test(parts[2]) ? parts[2] : "");
      if (progToken) {
        const num = parseFloat(progToken.replace(/[^0-9.]/g, ""));
        if (Number.isFinite(num)) {
          progress = Math.max(0, Math.min(100, num));
        }
      }
      tasks.push({ name, start, end, progress });
    });

    if (tasks.length === 0) {
      return parseGantt(DEFAULT_SAMPLES.gantt);
    }

    const DAY_MS = 86400000;
    let minTime = Math.min(...tasks.map((t) => t.start.getTime()));
    let maxTime = Math.max(...tasks.map((t) => t.end.getTime()));

    if (!today) {
      const now = new Date();
      today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
      // If system today is completely outside the sample range, place inside range only if sample is far away
      if (today.getTime() < minTime - 21 * DAY_MS || today.getTime() > maxTime + 21 * DAY_MS) {
        today = new Date(minTime + Math.round((maxTime - minTime) * 0.42));
      }
    } else {
      if (today.getTime() < minTime) minTime = today.getTime();
      if (today.getTime() > maxTime) maxTime = today.getTime();
    }

    // Pad range to full week boundaries
    const minDate = new Date(minTime - 2 * DAY_MS);
    const maxDate = new Date(maxTime + 3 * DAY_MS);
    const spanDays = Math.max(7, Math.ceil((maxDate.getTime() - minDate.getTime()) / DAY_MS));
    const totalWeeks = Math.max(2, Math.ceil(spanDays / 7));
    const alignedMax = new Date(minDate.getTime() + totalWeeks * 7 * DAY_MS);

    return { today, tasks, minDate, maxDate: alignedMax, totalWeeks };
  }

  function parseQuadrant(rawText) {
    const lines = cleanLines(rawText);
    const effective = lines.length ? lines : cleanLines(DEFAULT_SAMPLES.quadrant);

    let xAxis = "급한 정도 (긴급도)";
    let yAxis = "중요한 정도 (중요도)";
    let quadrants = ["지금 하기", "계획하기", "맡기기", "버리기"];
    const items = [];

    effective.forEach((line) => {
      const xMatch = line.match(/^(x축|가로축|x)\s*[:：]\s*(.+)$/i);
      if (xMatch) {
        xAxis = xMatch[2].trim();
        return;
      }
      const yMatch = line.match(/^(y축|세로축|y)\s*[:：]\s*(.+)$/i);
      if (yMatch) {
        yAxis = yMatch[2].trim();
        return;
      }
      const qMatch = line.match(/^(사분면|영역|quadrants?)\s*[:：]\s*(.+)$/i);
      if (qMatch) {
        const qs = qMatch[2].split(/[|,，\/]+/).map((s) => s.trim()).filter(Boolean);
        if (qs.length >= 4) {
          quadrants = qs.slice(0, 4);
        }
        return;
      }

      const parts = line.split(/[|,，\t]+/).map((s) => s.trim()).filter(Boolean);
      if (parts.length >= 3) {
        const name = parts[0];
        const x = parseFloat(parts[1]);
        const y = parseFloat(parts[2]);
        if (Number.isFinite(x) && Number.isFinite(y)) {
          items.push({
            name,
            x: Math.max(0, Math.min(100, x)),
            y: Math.max(0, Math.min(100, y))
          });
        }
      } else if (parts.length === 2) {
        // Optional text quadrant keyword: "할 일 | 지금 하기"
        const qKey = parts[1];
        let pos = null;
        if (/지금|즉시|긴급.*중요|q1/i.test(qKey)) pos = [76, 76];
        else if (/계획|일정|q2/i.test(qKey)) pos = [24, 76];
        else if (/맡기|위임|q3/i.test(qKey)) pos = [76, 24];
        else if (/버리|제거|보류|q4/i.test(qKey)) pos = [24, 24];
        if (pos) {
          items.push({ name: parts[0], x: pos[0], y: pos[1] });
        }
      }
    });

    if (items.length === 0) {
      return parseQuadrant(DEFAULT_SAMPLES.quadrant);
    }

    return { xAxis, yAxis, quadrants, items };
  }

  function parseFishbone(rawText) {
    const lines = cleanLines(rawText);
    const effective = lines.length ? lines : cleanLines(DEFAULT_SAMPLES.fishbone);

    let problem = "핵심 문제";
    const categories = [];
    let currentCat = null;

    effective.forEach((rawLine) => {
      const indentMatch = rawLine.match(/^(\s*)/);
      const indent = indentMatch ? indentMatch[1].replace(/\t/g, "  ").length : 0;
      const trimmed = rawLine.trim();

      const probMatch = trimmed.match(/^(문제|결과|목표|이슈|현상|problem|effect)\s*[:：]\s*(.+)$/i);
      if (probMatch) {
        problem = probMatch[2].trim();
        return;
      }

      const bulletMatch = trimmed.match(/^[-*•·+]\s*(.+)$/);
      const content = bulletMatch ? bulletMatch[1].trim() : trimmed;

      const inlineMatch = content.match(/^([^:：]+)\s*[:：]\s*(.+)$/);
      if (inlineMatch && indent < 2) {
        const cat = {
          name: inlineMatch[1].trim(),
          causes: inlineMatch[2].split(/[,，|\/]+/).map((s) => s.trim()).filter(Boolean)
        };
        categories.push(cat);
        currentCat = cat;
        return;
      }

      if (indent >= 2 || (bulletMatch && rawLine.startsWith("  "))) {
        if (!currentCat) {
          currentCat = { name: "기타 원인", causes: [] };
          categories.push(currentCat);
        }
        currentCat.causes.push(content);
      } else if (!bulletMatch && problem === "핵심 문제" && categories.length === 0) {
        problem = content;
      } else {
        const cat = { name: content, causes: [] };
        categories.push(cat);
        currentCat = cat;
      }
    });

    if (categories.length === 0) {
      return parseFishbone(DEFAULT_SAMPLES.fishbone);
    }

    return {
      problem,
      categories: categories.slice(0, 6)
    };
  }

  function parseTreemap(rawText) {
    const lines = cleanLines(rawText);
    const effective = lines.length ? lines : cleanLines(DEFAULT_SAMPLES.treemap);

    const items = [];
    effective.forEach((line) => {
      const m = line.match(/^(.+?)\s*[|,，:\t]\s*(-?\d+(?:\.\d+)?)\s*%?\s*$/);
      if (m) {
        const name = m[1].trim();
        const value = Math.max(0, parseFloat(m[2]));
        if (name && Number.isFinite(value) && value > 0) {
          items.push({ name, value });
        }
      }
    });

    if (items.length === 0) {
      return parseTreemap(DEFAULT_SAMPLES.treemap);
    }

    items.sort((a, b) => b.value - a.value);
    const total = items.reduce((s, it) => s + it.value, 0) || 1;
    items.forEach((it) => {
      it.percent = (it.value / total) * 100;
    });

    return { items, total };
  }

  function parseSankey(rawText) {
    const lines = cleanLines(rawText);
    const effective = lines.length ? lines : cleanLines(DEFAULT_SAMPLES.sankey);

    let unit = "";
    const links = [];
    const nodeMap = new Map();

    function ensureNode(name) {
      const key = String(name || "").trim();
      if (!key) return null;
      if (!nodeMap.has(key)) {
        nodeMap.set(key, {
          id: `k${nodeMap.size + 1}`,
          name: key,
          inFlow: 0,
          outFlow: 0,
          total: 0,
          stage: 0
        });
      }
      return nodeMap.get(key);
    }

    effective.forEach((line) => {
      const unitMatch = line.match(/^(단위|unit)\s*[:：]\s*(.+)$/i);
      if (unitMatch) {
        unit = unitMatch[2].trim();
        return;
      }

      // Format: "출발 -> 도착 | 금액" or "출발 -> 도착 : 금액" or "출발, 도착, 금액"
      const arrowMatch = line.match(/^(.+?)\s*(?:-->|->|=>)\s*(.+?)\s*[|,，:\t]\s*([\d.,]+)\s*(.*)$/);
      if (arrowMatch) {
        const src = ensureNode(arrowMatch[1]);
        const tgt = ensureNode(arrowMatch[2]);
        const value = parseFloat(arrowMatch[3].replace(/,/g, ""));
        if (!unit && arrowMatch[4] && arrowMatch[4].trim()) {
          unit = arrowMatch[4].trim();
        }
        if (src && tgt && src.id !== tgt.id && Number.isFinite(value) && value > 0) {
          links.push({ source: src.id, target: tgt.id, value });
          src.outFlow += value;
          tgt.inFlow += value;
        }
        return;
      }

      const parts = line.split(/[|,，\t]+/).map((s) => s.trim()).filter(Boolean);
      if (parts.length >= 3) {
        const src = ensureNode(parts[0]);
        const tgt = ensureNode(parts[1]);
        const value = parseFloat(parts[2].replace(/,/g, ""));
        if (src && tgt && src.id !== tgt.id && Number.isFinite(value) && value > 0) {
          links.push({ source: src.id, target: tgt.id, value });
          src.outFlow += value;
          tgt.inFlow += value;
        }
      }
    });

    const nodes = Array.from(nodeMap.values());
    if (nodes.length === 0 || links.length === 0) {
      return parseSankey(DEFAULT_SAMPLES.sankey);
    }

    nodes.forEach((n) => {
      n.total = Math.max(n.inFlow, n.outFlow, 1);
    });

    // Compute stage via longest path from source nodes
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const inDeg = new Map(nodes.map((n) => [n.id, 0]));
    const adj = new Map(nodes.map((n) => [n.id, []]));
    links.forEach((l) => {
      adj.get(l.source).push(l.target);
      inDeg.set(l.target, (inDeg.get(l.target) || 0) + 1);
    });

    const q = nodes.filter((n) => inDeg.get(n.id) === 0).map((n) => n.id);
    const seen = new Set();
    while (q.length) {
      const id = q.shift();
      seen.add(id);
      const u = byId.get(id);
      adj.get(id).forEach((vid) => {
        const v = byId.get(vid);
        if (v.stage < u.stage + 1) v.stage = u.stage + 1;
        inDeg.set(vid, inDeg.get(vid) - 1);
        if (inDeg.get(vid) === 0) q.push(vid);
      });
    }

    // Push pure sinks (nodes with no outgoing links) to rightmost stage for clean L->R layout
    const maxStage = Math.max(...nodes.map((n) => n.stage), 1);
    nodes.forEach((n) => {
      if (n.outFlow === 0 && n.inFlow > 0) n.stage = maxStage;
    });

    return { unit, nodes, links, maxStage };
  }

  function fromBlocksToDiagramText(type, blocks, titleText) {
    const cleanBlocks = (Array.isArray(blocks) ? blocks : [])
      .map((b) => String(b?.text || "").replace(/\s+/g, " ").trim())
      .filter((t) => t && !/^(항목|단계|영역|내용|세부 내용)\s*\d*$/.test(t) && t !== "내용");

    if (cleanBlocks.length < 2) {
      return getDefaultText(type);
    }

    const title = String(titleText || "").replace(/\s+/g, " ").trim() || "핵심 주제";

    if (type === "mindmapSvg") {
      const lines = [title];
      cleanBlocks.slice(0, 6).forEach((t) => {
        const parts = t.split(/[:：]/);
        if (parts.length >= 2) {
          lines.push(`- ${parts[0].trim()}`);
          parts.slice(1).join(":").split(/[,·\/]/).map((s) => s.trim()).filter(Boolean).slice(0, 3).forEach((sub) => {
            lines.push(`  - ${sub}`);
          });
        } else {
          lines.push(`- ${t.slice(0, 26)}`);
        }
      });
      return lines.join("\n");
    }

    if (type === "treemap") {
      const numeric = [];
      cleanBlocks.forEach((t) => {
        const m = t.match(/^(.+?)\s*[:：|-]?\s*(\d+(?:\.\d+)?)\s*%?$/);
        if (m) numeric.push(`${m[1].trim()} | ${m[2]}`);
      });
      if (numeric.length >= 2) return numeric.join("\n");
      return getDefaultText(type);
    }

    if (type === "flowchart") {
      const lines = [`[시작] ${cleanBlocks[0].slice(0, 24)}`];
      for (let i = 1; i < cleanBlocks.length - 1 && i <= 5; i += 1) {
        lines.push(`-> (작업) ${cleanBlocks[i].slice(0, 24)}`);
      }
      lines.push(`-> [끝] ${cleanBlocks[cleanBlocks.length - 1].slice(0, 24)}`);
      return lines.join("\n");
    }

    if (type === "quadrant" && cleanBlocks.length >= 4) {
      const coords = [[80, 82], [25, 80], [78, 26], [24, 22], [66, 68], [34, 64], [65, 36], [36, 34]];
      const header = [
        "X축: 급한 정도 (긴급도)",
        "Y축: 중요한 정도 (중요도)",
        "사분면: 지금 하기 | 계획하기 | 맡기기 | 버리기"
      ];
      cleanBlocks.slice(0, 8).forEach((t, i) => {
        const [x, y] = coords[i % coords.length];
        header.push(`${t.slice(0, 22)} | ${x} | ${y}`);
      });
      return header.join("\n");
    }

    if (type === "fishbone") {
      const lines = [`문제: ${title.slice(0, 28)}`];
      cleanBlocks.slice(0, 6).forEach((t) => {
        const parts = t.split(/[:：]/);
        if (parts.length >= 2) {
          lines.push(`- ${parts[0].trim()}: ${parts.slice(1).join(":").trim()}`);
        } else {
          lines.push(`- ${t.slice(0, 20)}: 세부 원인 입력`);
        }
      });
      return lines.join("\n");
    }

    return getDefaultText(type);
  }

  const api = {
    DEFAULT_SAMPLES,
    SYNTAX_HINTS,
    getDefaultText,
    getSyntaxHint,
    fromBlocksToDiagramText,
    parsers: {
      flowchart: parseFlowchart,
      mindmapSvg: parseMindmap,
      swimlane: parseSwimlane,
      gantt: parseGantt,
      quadrant: parseQuadrant,
      fishbone: parseFishbone,
      treemap: parseTreemap,
      sankey: parseSankey
    }
  };

  if (typeof window !== "undefined") {
    window.PptSvgDiagramSamples = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
