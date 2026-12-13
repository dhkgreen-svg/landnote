'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Sparkles,
  Mic,
  MicOff,
  Camera,
  Volume2,
  CheckCircle,
  AlertCircle,
  X,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  ShieldCheck,
  Home,
  MessageSquare,
  BookOpen,
  ExternalLink,
  Info,
} from 'lucide-react';
import { AdSenseSlot } from '@/components/AdSenseSlot';
import {
  KPGA_RULEBOOK_CHAPTERS,
  RULE_CATEGORIES,
  RuleCategoryId,
  CATEGORIZED_RULES,
  CategorizedRuleItem,
  RulebookChapter,
} from '@/lib/rulebookData';
import { CHAPTER_WEBTOONS, getChapterWebtoon } from '@/lib/chapterWebtoons';
import { RuleSituationDiagram } from '@/components/RuleSituationDiagram';
import { ChapterCutDiagram, ChapterThumbnail } from '@/components/ChapterCutDiagram';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { NPGA_RULEBOOK_CHAPTERS, CATEGORIZED_RULES_JA } from '@/lib/rulebookDataJa';
import { RuleComparisonModal } from '@/components/RuleComparisonModal';
import { useSportMode } from '@/lib/sportMode';
import { GolfOfficialRulesView } from '@/components/GolfRulesModal';

export default function RulesPage() {
  const router = useRouter();
  const [sportMode] = useSportMode();
  const { isJapanese } = useTranslation();
  const [ruleSet, setRuleSet] = useState<'kpga' | 'npga'>(isJapanese ? 'npga' : 'kpga');
  const [showComparisonModal, setShowComparisonModal] = useState(false);

  useEffect(() => {
    setRuleSet(isJapanese ? 'npga' : 'kpga');
  }, [isJapanese]);

  const isJp = isJapanese || ruleSet === 'npga';
  const activeChapters = isJp ? NPGA_RULEBOOK_CHAPTERS : KPGA_RULEBOOK_CHAPTERS;
  const activeAllRules = isJp ? CATEGORIZED_RULES_JA : CATEGORIZED_RULES;

  const [selectedCategory, setSelectedCategory] = useState<RuleCategoryId>('ob');
  const [fontSizeMode, setFontSizeMode] = useState<'normal' | 'large' | 'xlarge'>('large');
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [rulebookViewMode, setRulebookViewMode] = useState<'webtoon' | 'articles'>('webtoon');
  const [chapterModalMode, setChapterModalMode] = useState<'webtoon' | 'articles'>('webtoon');
  const [qaModalMode, setQaModalMode] = useState<'webtoon' | 'text'>('webtoon');
  const [questionText, setQuestionText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [activeVerdict, setActiveVerdict] = useState<CategorizedRuleItem | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [selectedChapter, setSelectedChapter] = useState<RulebookChapter | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);
  const isListeningRef = useRef(false);
  const questionTextRef = useRef('');
  const chapterScrollRef = useRef<HTMLDivElement>(null);
  const qaScrollRef = useRef<HTMLDivElement>(null);

  const currentChapterIndex = selectedChapter
    ? activeChapters.findIndex((c) => c.id === selectedChapter.id)
    : -1;
  const prevChapter =
    currentChapterIndex > 0 ? activeChapters[currentChapterIndex - 1] : null;
  const nextChapter =
    currentChapterIndex >= 0 && currentChapterIndex < activeChapters.length - 1
      ? activeChapters[currentChapterIndex + 1]
      : null;

  const handleGoToChapter = (ch: RulebookChapter) => {
    setSelectedChapter(ch);
    if (chapterScrollRef.current) {
      chapterScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Q&A Category questions & sequential navigation
  const currentCategoryQuestions = activeAllRules.filter(
    (r) => r.category === (activeVerdict?.category || selectedCategory)
  );
  const currentQuestionIndex = activeVerdict
    ? currentCategoryQuestions.findIndex((r) => r.id === activeVerdict.id)
    : -1;
  const prevQuestion =
    currentQuestionIndex > 0 ? currentCategoryQuestions[currentQuestionIndex - 1] : null;
  const nextQuestion =
    currentQuestionIndex >= 0 && currentQuestionIndex < currentCategoryQuestions.length - 1
      ? currentCategoryQuestions[currentQuestionIndex + 1]
      : null;

  const handleGoToQuestion = (q: CategorizedRuleItem) => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setActiveVerdict(q);
    if (qaScrollRef.current) {
      qaScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    questionTextRef.current = questionText;
  }, [questionText]);

  // Load saved font size preference & URL view query
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('parkon_rules_fontsize') as 'normal' | 'large' | 'xlarge';
      if (saved && ['normal', 'large', 'xlarge'].includes(saved)) {
        setFontSizeMode(saved);
      }
      const params = new URLSearchParams(window.location.search);
      const view = params.get('view');
      if (view === 'articles') {
        setRulebookViewMode('articles');
      } else if (view === 'webtoon') {
        setRulebookViewMode('webtoon');
      }
    }
  }, []);

  const handleSetFontSize = (mode: 'normal' | 'large' | 'xlarge') => {
    setFontSizeMode(mode);
    if (typeof window !== 'undefined') {
      localStorage.setItem('parkon_rules_fontsize', mode);
    }
  };

  // Senior Font Scale Helper Classes
  const fsBody = fontSizeMode === 'xlarge' ? 'text-base' : fontSizeMode === 'large' ? 'text-sm' : 'text-xs';
  const fsTitle = fontSizeMode === 'xlarge' ? 'text-lg' : fontSizeMode === 'large' ? 'text-base' : 'text-sm';
  const fsSmall = fontSizeMode === 'xlarge' ? 'text-sm' : fontSizeMode === 'large' ? 'text-xs' : 'text-[11px]';
  const fsArticle = fontSizeMode === 'xlarge' ? 'text-base leading-relaxed' : fontSizeMode === 'large' ? 'text-sm leading-relaxed' : 'text-xs leading-relaxed';

  // Initialize Speech Recognition (Continuous mode without 5-second timeout)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.lang = 'ko-KR';
        recognition.continuous = true;
        recognition.interimResults = true;

        recognition.onresult = (event: any) => {
          let fullTranscript = '';
          for (let i = 0; i < event.results.length; ++i) {
            fullTranscript += event.results[i][0].transcript + ' ';
          }
          const text = fullTranscript.trim();
          if (text) {
            setQuestionText(text);
          }
        };

        recognition.onerror = (err: any) => {
          console.warn('Speech recognition status:', err);
        };

        recognition.onend = () => {
          if (isListeningRef.current) {
            try {
              recognition.start();
            } catch (e) {}
          } else {
            setIsListening(false);
          }
        };

        recognitionRef.current = recognition;
      } else {
        setSpeechSupported(false);
      }
    }

    return () => {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Voice start: 음성 문의 시작
  const startVoiceInput = () => {
    if (!recognitionRef.current) {
      alert('현재 브라우저에서는 음성 인식을 지원하지 않거나 마이크 권한이 필요합니다. 문자 입력을 이용해 주세요.');
      return;
    }

    try {
      isListeningRef.current = true;
      setIsListening(true);
      recognitionRef.current.start();
    } catch (err) {
      console.error('Speech recognition error:', err);
    }
  };

  // Voice cancel: 음성 문의 취소
  const cancelVoiceInput = () => {
    isListeningRef.current = false;
    setIsListening(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {}
    }
  };

  // Voice finish & submit
  const finishVoiceAndSubmit = () => {
    isListeningRef.current = false;
    setIsListening(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {}
    }
    setTimeout(() => {
      handleInstantVerdict(questionTextRef.current || questionText, selectedCategory);
    }, 100);
  };

  // Photo upload / capture handler
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setPhotoPreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const removePhoto = () => {
    setPhotoPreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Close verdict modal
  const closeModal = () => {
    setShowModal(false);
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  // Open modal directly from question item click
  const openRuleModal = (rule: CategorizedRuleItem) => {
    setActiveVerdict(rule);
    setQaModalMode('webtoon');
    setShowModal(true);
    setTimeout(() => {
      qaScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }, 50);
  };

  // Instant Verdict Solver Engine (Gemini AI 연동 + 50개 DB 매칭)
  const handleInstantVerdict = async (query = questionText, cat = selectedCategory) => {
    const trimmed = (query || '').trim();
    setIsAnalyzing(true);

    try {
      // 1. 제미나이 AI 실시간 질의
      if (trimmed) {
        const res = await fetch('/api/solomon', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: trimmed, category: cat }),
        });

        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data) {
            const aiData: CategorizedRuleItem = {
              id: 'ai-verdict',
              category: cat,
              categoryLabel: 'AI 솔로몬 판정',
              title: json.data.title || trimmed,
              situation: json.data.situation || trimmed,
              verdict: json.data.verdict,
              penalty: json.data.penalty,
              procedure: json.data.procedure,
              tags: json.data.tags || ['솔로몬', '공인판정'],
              officialArticle: json.data.officialArticle || '제33조(아웃 오브 바운즈: OB 및 처치)',
              officialRuleText:
                json.data.officialRuleText ||
                '대한파크골프협회 공인 규정에 따라 인플레이 구역 여부 및 벌타를 판정합니다.',
              voiceAnswer: json.data.voiceAnswer,
            };
            setActiveVerdict(aiData);
            setShowModal(true);
            setIsAnalyzing(false);
            return;
          }
        }
      }
    } catch (err) {
      console.warn('Gemini API fetch error, falling back to local database:', err);
    }

    // 2. 오프라인 또는 기본 매칭 폴백 (50개 DB 검색)
    const lower = trimmed.toLowerCase();
    let matchedRule: CategorizedRuleItem | null = null;
    if (lower) {
      matchedRule =
        activeAllRules.find((r) => {
          return (
            r.title.toLowerCase().includes(lower) ||
            r.situation.toLowerCase().includes(lower) ||
            r.tags.some((t) => lower.includes(t.toLowerCase()) || t.toLowerCase().includes(lower))
          );
        }) || null;
    }

    if (!matchedRule) {
      matchedRule =
        activeAllRules.find((r) => r.category === cat) || activeAllRules[0];
    }

    setActiveVerdict(matchedRule);
    setShowModal(true);
    setIsAnalyzing(false);
  };

  // Text-To-Speech (TTS)
  const speakVerdict = (rule: CategorizedRuleItem) => {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      alert('음성 출력을 지원하지 않는 기기입니다.');
      return;
    }

    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }

    window.speechSynthesis.cancel();
    const voiceMsg = rule.voiceAnswer
      ? rule.voiceAnswer
      : `${rule.verdict.replace(/【|】/g, '').trim()}. ${rule.procedure.trim()}`;

    const cleanText = voiceMsg.replace(/【|】/g, '').trim();
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = 'ko-KR';
    utterance.rate = 1.45;

    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);

    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const currentCategoryRules = activeAllRules.filter(
    (r) => r.category === selectedCategory
  );
  const rawCategoryMeta = RULE_CATEGORIES.find((c) => c.id === selectedCategory);
  const selectedCategoryMeta = rawCategoryMeta
    ? {
        ...rawCategoryMeta,
        label: isJp
          ? rawCategoryMeta.id === 'ob'
            ? 'OB (コース外)'
            : rawCategoryMeta.id === 'hazard_relief'
            ? 'ウォーターハザード・救済'
            : rawCategoryMeta.id === 'putting_green'
            ? 'パッティンググリーン・ピン'
            : rawCategoryMeta.id === 'tee_swing'
            ? 'ティーショット・スイング・打数'
            : rawCategoryMeta.id === 'touch_penalty'
            ? 'ボール接触・球の処置'
            : 'スコア・マナー・エチケット'
          : rawCategoryMeta.label,
        badge: isJp
          ? `${activeAllRules.filter((r) => r.category === rawCategoryMeta.id).length}項目`
          : rawCategoryMeta.badge,
      }
    : undefined;

  if (sportMode === 'GOLF') {
    return (
      <GolfOfficialRulesView
        isJapanese={isJp}
        onBack={() => {
          if (typeof window !== 'undefined' && window.history.length > 1) {
            router.back();
          } else {
            router.push('/');
          }
        }}
      />
    );
  }

  return (
    <div className="p-4 max-w-md mx-auto space-y-4 pb-16">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined' && window.history.length > 1) {
                router.back();
              } else {
                router.push('/');
              }
            }}
            className="p-2 -ml-2 text-stone-700 hover:text-stone-950 cursor-pointer"
            title="이전으로"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
          <div className="flex-1">
            <h2 className="text-xl font-black text-stone-900 flex items-center gap-1.5">
              <span className="w-7 h-7 rounded-full bg-emerald-600 text-white flex items-center justify-center text-sm">
                ⚖️
              </span>
              <span>{isJapanese || ruleSet === 'npga' ? 'ルール判定ソロモン' : '룰 솔로몬'}</span>
              <span className="text-xs bg-amber-400 text-emerald-950 font-black px-2 py-0.5 rounded-full shadow-sm">
                {isJapanese || ruleSet === 'npga' ? '1秒判定' : '1초 판정'}
              </span>
            </h2>
            <p className="text-xs text-stone-600 font-bold mt-0.5">
              {ruleSet === 'npga'
                ? '(公社)日本パークゴルフ協会 公式競技規則 準拠'
                : '필드 분쟁 즉시 해결 · (사)대한파크골프협회 공인 규정 준거'}
            </p>
          </div>
        </div>

        {/* 대표님 요청: 상단 우측 닫기 (X) 버튼 누르면 항상 직전 화면으로 복귀 */}
        <button
          type="button"
          onClick={() => {
            if (typeof window !== 'undefined' && window.history.length > 1) {
              router.back();
            } else {
              router.push('/');
            }
          }}
          className="p-2 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-xl transition cursor-pointer"
          title={isJp ? '閉じる (前の画面へ)' : '닫기 (이전 화면으로)'}
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Senior Font Size Controller Bar */}
      <div className="bg-stone-100 border border-stone-300/80 rounded-2xl p-2 px-3 flex items-center justify-between shadow-2xs">
        <div className="flex items-center gap-1.5 text-stone-700 font-black text-xs">
          <span>🔍</span>
          <span>{isJp ? '文字サイズ' : '글자 크기'}</span>
        </div>
        <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-stone-200 shadow-2xs">
          <button
            type="button"
            onClick={() => handleSetFontSize('normal')}
            className={`px-2.5 py-1 rounded-lg text-xs font-black transition ${
              fontSizeMode === 'normal'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            {isJp ? '標準' : '보통'}
          </button>
          <button
            type="button"
            onClick={() => handleSetFontSize('large')}
            className={`px-2.5 py-1 rounded-lg text-xs font-black transition flex items-center gap-1 ${
              fontSizeMode === 'large'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <span>{isJp ? '大' : '크게'}</span>
            <span className={`text-[9px] px-1 py-0.2 rounded-full font-black ${
              fontSizeMode === 'large' ? 'bg-amber-400 text-emerald-950' : 'bg-emerald-100 text-emerald-800'
            }`}>
              {isJp ? 'おすすめ' : '추천'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => handleSetFontSize('xlarge')}
            className={`px-2.5 py-1 rounded-lg text-xs font-black transition ${
              fontSizeMode === 'xlarge'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            {isJp ? '特大' : '아주크게'}
          </button>
        </div>
      </div>

      {/* 🇰🇷 KPGA vs 🇯🇵 NPGA RuleSet Toggle & Han-Il Comparison Banner */}
      <div className="space-y-2">
        <div className="bg-stone-100 p-1 rounded-2xl border border-stone-200 grid grid-cols-2 gap-1.5 shadow-2xs">
          <button
            type="button"
            onClick={() => setRuleSet('kpga')}
            className={`py-2 px-3 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 cursor-pointer ${
              ruleSet === 'kpga'
                ? 'bg-emerald-800 text-white shadow-sm'
                : 'text-stone-600 hover:text-stone-950'
            }`}
          >
            <span>🇰🇷</span>
            <span>{isJp ? '韓国 (KPGA公認規程)' : '대한파크골프협회 (KPGA)'}</span>
          </button>
          <button
            type="button"
            onClick={() => setRuleSet('npga')}
            className={`py-2 px-3 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 cursor-pointer ${
              ruleSet === 'npga'
                ? 'bg-emerald-800 text-white shadow-sm'
                : 'text-stone-600 hover:text-stone-950'
            }`}
          >
            <span>🇯🇵</span>
            <span>{isJp ? '日本 (NPGA公式規則)' : '일본파크골프협회 (NPGA)'}</span>
          </button>
        </div>

        {/* ⚡ Han-Il Rule Comparison Banner */}
        <button
          type="button"
          onClick={() => setShowComparisonModal(true)}
          className="w-full bg-gradient-to-r from-amber-400 via-amber-300 to-amber-400 hover:from-amber-300 hover:to-amber-200 text-stone-950 font-black p-2.5 rounded-2xl shadow-xs border border-amber-500/50 flex items-center justify-between gap-2 transition active:scale-[0.98] cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <span className="text-base">⚡</span>
            <div className="text-left">
              <span className="text-xs font-black">
                {isJp ? '日韓パークゴルフ公認ルール 4大ポイント比較' : '한·일 파크골프 공인 룰 4대 핵심 비교표'}
              </span>
              <p className="text-[10px] text-amber-900 font-bold">
                {isJp ? '1mmセーフ・ティー23mm・公認マーク・救済の違い' : 'OB 1mm 판정 · 티 23mm 제한 · NPGA 공인마크 · 수로 구제'}
              </p>
            </div>
          </div>
          <span className="text-xs bg-stone-900 text-amber-300 px-2 py-0.5 rounded-full font-black shrink-0">
            {isJp ? '比較を見る >' : '비교 보기 >'}
          </span>
        </button>
      </div>

      {/* Guide Banner with Mascot Parky */}
      <div className="bg-emerald-800 text-white rounded-3xl p-4 shadow-md flex items-center gap-3.5 border border-amber-400/60">
        <img
          src="/parky.jpg"
          alt={isJp ? 'マスコット・パーキー' : '마스코트 파키'}
          className="w-16 h-16 rounded-2xl object-cover shrink-0 border-2 border-amber-300 shadow-md"
        />
        <div>
          <div className="flex items-center gap-1.5">
            <span className="bg-amber-400 text-emerald-950 text-[10px] font-black px-2 py-0.5 rounded-full">
              {ruleSet === 'npga' ? 'NPGA公式' : '공식 경기위원'}
            </span>
            <h3 className="font-extrabold text-sm text-amber-300">
              {isJp ? 'パーキーが1秒で判定します！' : '파키(Parky)가 1초 판정해 드려요!'}
            </h3>
          </div>
          <p className="text-xs text-emerald-100 mt-1 leading-relaxed break-keep font-medium">
            {isJp
              ? '同伴者とルールの見解が分かれた時、公式ルールや分野別質問をタップするとポップアップで分かりやすい詳細判定を即座に確認できます！'
              : '동반자와 룰이 엇갈릴 때 공식 룰북 항목이나 분야별 질문 문항을 누르시면 팝업창에서 명쾌한 세부 판정을 즉시 보실 수 있습니다!'}
          </p>
        </div>
      </div>

      {/* ========================================================= */}
      {/* 1. 공인 공식 룰북 (KPGA / NPGA 자동 전환) */}
      {/* ========================================================= */}
      <div className="bg-white rounded-3xl border-2 border-emerald-600 shadow-md p-4 space-y-3.5">
        <div className="flex items-center justify-between border-b border-stone-200/80 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-amber-400 text-emerald-950 font-black flex items-center justify-center text-xl shadow-md shrink-0">
              {ruleSet === 'npga' ? '🇯🇵' : '🇰🇷'}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="bg-amber-400 text-emerald-950 text-[10px] font-black px-2 py-0.5 rounded-full shrink-0">
                  {ruleSet === 'npga' ? 'NPGA公認' : '협회 공인'}
                </span>
                <h3 className="font-extrabold text-xs sm:text-sm text-stone-900 leading-tight">
                  {ruleSet === 'npga'
                    ? '(公社)日本パークゴルフ協会 公式競技規則'
                    : '(사)대한파크골프협회 공식 룰북'}
                </h3>
              </div>
              <p className="text-xs text-stone-600 font-bold mt-0.5">
                {ruleSet === 'npga'
                  ? '日本パークゴルフ協会公認の公式規程集'
                  : '딱딱한 규정을 파키 캐릭터 만화로 쉽고 재미있게 만나보세요!'}
              </p>
            </div>
          </div>
          <span className="text-[11px] font-black text-emerald-800 bg-emerald-50 border border-emerald-300 px-2 py-0.5 rounded-full shrink-0">
            {ruleSet === 'npga' ? `全 ${activeChapters.length}章` : `총 ${activeChapters.length}개 장`}
          </span>
        </div>

        {/* View Mode Switch: 파키 만화 웹툰 모드 vs 규정집 조항 목록 */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-stone-100 rounded-2xl border border-stone-200">
          <button
            type="button"
            onClick={() => setRulebookViewMode('webtoon')}
            className={`py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition ${
              rulebookViewMode === 'webtoon'
                ? 'bg-emerald-700 text-white shadow-sm'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <span>🎨</span>
            <span>{isJapanese || ruleSet === 'npga' ? 'パキ公式マンガ' : '파키 만화 웹툰 모드'}</span>
            <span className="text-[9px] bg-amber-400 text-emerald-950 px-1.5 py-0.5 rounded-full font-black">
              {isJapanese || ruleSet === 'npga' ? 'おすすめ' : '추천'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setRulebookViewMode('articles')}
            className={`py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition ${
              rulebookViewMode === 'articles'
                ? 'bg-emerald-700 text-white shadow-sm'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <span>📜</span>
            <span>{isJapanese || ruleSet === 'npga' ? '規程集・条文一覧' : '규정집 조항 목록'}</span>
          </button>
        </div>

        {/* 1) 파키 만화 웹툰 보기 모드 */}
        {rulebookViewMode === 'webtoon' && (
          <div className="space-y-2.5 pt-0.5">
            {activeChapters.map((ch) => {
              const webtoon = getChapterWebtoon(ch.id, isJp);
              return (
                <div
                  key={ch.id}
                  onClick={() => {
                    setSelectedChapter(ch);
                    setChapterModalMode('webtoon');
                  }}
                  className="p-3 rounded-2xl border-2 border-emerald-200/90 bg-gradient-to-r from-emerald-50/70 via-white to-amber-50/40 hover:border-emerald-600 shadow-sm transition active:scale-[0.98] cursor-pointer group flex items-center gap-3"
                >
                  {/* Situation Webtoon Thumbnail */}
                  <div className="relative w-16 h-16 rounded-xl overflow-hidden border-2 border-emerald-300 shadow-sm shrink-0 bg-stone-900 group-hover:border-amber-400 transition">
                    <ChapterThumbnail chapterId={ch.id} isJp={isJp} />
                    <span className="absolute bottom-0 inset-x-0 bg-emerald-950/85 text-[9px] text-amber-300 font-black text-center py-0.5">
                      {isJp ? `規程集 ${ch.chapterNumber}` : ch.chapterNumber}
                    </span>
                  </div>

                  {/* Chapter Info */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-black bg-amber-400 text-emerald-950 px-1.5 py-0.5 rounded-md shrink-0">
                        {webtoon ? (isJp ? `全${webtoon.totalCuts}コマ漫画` : `총 ${webtoon.totalCuts}컷 만화`) : (isJp ? 'マンガ' : '만화')}
                      </span>
                      <h4 className="font-extrabold text-xs text-stone-900 truncate">
                        {ch.title}
                      </h4>
                    </div>
                    <p className="text-[11px] text-stone-600 font-bold truncate mt-1">
                      {webtoon?.subtitle || ch.summary}
                    </p>
                  </div>

                  {/* Read Button */}
                  <div className="shrink-0 flex items-center gap-1">
                    <span className="text-[11px] font-black text-emerald-900 bg-white group-hover:bg-emerald-600 group-hover:text-white px-2.5 py-1.5 rounded-xl transition border border-emerald-300 shadow-sm flex items-center gap-1">
                      <span>{isJp ? '漫画を見る >' : '만화 보기 >'}</span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* 2) 조항 리스트 모드 */}
        {rulebookViewMode === 'articles' && (
          <div className="space-y-2 pt-0.5">
            {activeChapters.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  setSelectedChapter(ch);
                  setChapterModalMode('articles');
                }}
                className="w-full text-left p-3 rounded-2xl border-2 border-stone-200 hover:border-emerald-600 bg-stone-50/80 hover:bg-emerald-50/50 shadow-sm transition active:scale-[0.98] flex items-center justify-between gap-3 group"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-emerald-700 group-hover:bg-emerald-600 text-white font-black text-xs flex flex-col items-center justify-center shrink-0 shadow-sm transition">
                    <span className="text-[9px] text-amber-300 font-black">{isJp ? '公認' : '공인'}</span>
                    <span>{ch.chapterNumber}</span>
                  </span>
                  <div className="min-w-0">
                    <h4 className="font-extrabold text-xs text-stone-900 truncate">
                      {ch.title}
                    </h4>
                    <p className="text-[11px] text-stone-500 font-bold truncate mt-0.5">
                      {ch.summary}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-1">
                  <span className="text-[11px] font-black text-emerald-800 bg-white group-hover:bg-emerald-600 group-hover:text-white px-2 py-1 rounded-lg transition border border-emerald-200 shadow-sm">
                    {isJp ? '条文全文' : '조항 전문'}
                  </span>
                  <ChevronRight className="w-4 h-4 text-stone-400 group-hover:text-emerald-700 transition" />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ========================================================= */}
      {/* ========================================================= */}
      {/* 2. 규정 분야별 질문 선택 (카테고리별 팝업) */}
      {/* ========================================================= */}
      <div className="space-y-3">
        {/* Category Header */}
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5">
            <span className="text-base">📂</span>
            <span className="text-sm font-black text-stone-900">
              {isJapanese || ruleSet === 'npga' ? '規定分野別 Q&A 判定' : '규정 분야별 질문 선택 (카테고리별 팝업)'}
            </span>
          </div>
          <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-300 px-2 py-0.5 rounded-full">
            {isJapanese || ruleSet === 'npga' ? '全6分野・実戦判定' : '총 6개 분야 · 50문항'}
          </span>
        </div>

        {/* Categories List Cards (Like Chapter cards above) */}
        <div className="space-y-2.5 pt-0.5">
          {RULE_CATEGORIES.map((cat) => {
            const count = activeAllRules.filter((r) => r.category === cat.id).length;
            const localizedCatLabel =
              isJapanese || ruleSet === 'npga'
                ? cat.id === 'ob'
                  ? 'OB判定と境界線'
                  : cat.id === 'tee_swing'
                  ? 'ティーショットとスイング'
                  : cat.id === 'putting_green'
                  ? 'パッティングとグリーン'
                  : cat.id === 'hazard_relief'
                  ? '障害物・カジュアルウォーター救済'
                  : cat.id === 'touch_penalty'
                  ? '球の接触とペナルティ'
                  : 'スコア記録とエチケット'
                : cat.label;
            const localizedCatDesc =
              isJapanese || ruleSet === 'npga'
                ? cat.id === 'ob'
                  ? '1mmセーフ判定、手によるプレース規則'
                  : cat.id === 'tee_swing'
                  ? 'ティー高さ23mm制限、空振りの無罰'
                  : cat.id === 'putting_green'
                  ? 'マーク義務、ピン挟まりカップイン判定'
                  : cat.id === 'hazard_relief'
                  ? '排水溝・散水栓無罰1クラブ救済'
                  : cat.id === 'touch_penalty'
                  ? '二重打撃2打付加、同伴球衝突処置'
                  : 'コンシード禁止、安全確認マナー'
                : cat.description;
            return (
              <div
                key={cat.id}
                onClick={() => {
                  setSelectedCategory(cat.id);
                  setIsCategoryModalOpen(true);
                }}
                className="p-3 rounded-2xl border-2 border-emerald-200/90 bg-gradient-to-r from-emerald-50/70 via-white to-amber-50/40 hover:border-emerald-600 shadow-sm transition active:scale-[0.98] cursor-pointer group flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-xl bg-white border-2 border-emerald-300 shadow-xs flex items-center justify-center text-2xl shrink-0 group-hover:scale-105 transition">
                    {cat.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-black bg-amber-400 text-emerald-950 px-1.5 py-0.5 rounded-md shrink-0">
                        {isJapanese || ruleSet === 'npga' ? `${count || 5}項目` : `${count}문항`}
                      </span>
                      <h4 className="font-extrabold text-xs text-stone-900 truncate">
                        {localizedCatLabel}
                      </h4>
                    </div>
                    <p className="text-[11px] text-stone-500 font-bold truncate mt-0.5">
                      {localizedCatDesc}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-1">
                  <span className="text-[11px] font-black text-emerald-800 bg-white group-hover:bg-emerald-600 group-hover:text-white px-2.5 py-1.5 rounded-xl transition border border-emerald-200 shadow-xs flex items-center gap-1">
                    <span>{isJapanese || ruleSet === 'npga' ? '質問一覧' : '문항 보기'}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ========================================================= */}
      {/* 3. Q&A 질문하고 즉시 답 받기 (최하단 배치) */}
      {/* ========================================================= */}
      <div className="bg-white rounded-3xl border-2 border-emerald-600 shadow-md p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-black text-emerald-950 flex items-center gap-1">
            <MessageSquare className="w-4 h-4 text-emerald-700" />
            <span>{isJapanese || ruleSet === 'npga' ? 'Q&A 質問して即答判定 (入力 / 音声 / 写真)' : 'Q&A 질문하고 즉시 답 받기 (직접 입력 / 음성 / 사진)'}</span>
          </span>
          <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
            {isJapanese || ruleSet === 'npga' ? '1秒判定' : '1초 판정'}
          </span>
        </div>

        {/* Text Input Area */}
        <div className="relative">
          <textarea
            value={questionText}
            onChange={(e) => setQuestionText(e.target.value)}
            placeholder={
              isJapanese || ruleSet === 'npga'
                ? '例: ボールが白線にわずかに触れているのですがセーフですか？'
                : selectedCategory === 'ob'
                ? '예: 공이 OB 흰 선에 살짝 걸쳤는데 세이프인가요?'
                : selectedCategory === 'hazard_relief'
                ? '예: 연못 해저드에 공이 빠졌을 때 몇 벌타인가요?'
                : selectedCategory === 'putting_green'
                ? '예: 깃대를 맞고 밖으로 튕겨 나온 공은 홀인인가요?'
                : selectedCategory === 'tee_swing'
                ? '예: 헛스윙했는데 1타로 계산하나요?'
                : selectedCategory === 'touch_penalty'
                ? '예: 동반자 공을 맞췄는데 맞은 공은 어떻게 하나요?'
                : '궁금한 상황을 자유롭게 입력하세요 (예: 깃대 맞고 튕김, 헛스윙 1타 등)'
            }
            rows={2}
            className="w-full text-sm font-bold p-3 pr-8 rounded-2xl border-2 border-stone-200 focus:border-emerald-600 focus:outline-none resize-none placeholder:text-stone-400 leading-snug"
          />
          {questionText && (
            <button
              type="button"
              onClick={() => setQuestionText('')}
              className="absolute right-2.5 top-2.5 p-1 text-stone-400 hover:text-stone-700"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Voice & Photo Actions */}
        {isListening ? (
          <div className="bg-rose-50 border-2 border-rose-400 rounded-2xl p-3.5 space-y-2.5 animate-fadeIn">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-rose-600 animate-ping" />
                <span className="text-xs font-black text-rose-800">
                  {isJp ? '🎙️ 時間制限なくご自由にお話しください...' : '🎙️ 시간제한 없이 편안하게 말씀하세요...'}
                </span>
              </div>
              <span className="text-[11px] font-bold text-rose-600 bg-rose-100 px-2 py-0.5 rounded-full">
                {isJp ? '音声聞き取り中' : '실시간 음성 듣는 중'}
              </span>
            </div>
            <p className="text-[11px] text-stone-700 font-bold leading-relaxed">
              {isJp ? (
                <>状況を詳しくお話しいただいた後、下の <strong>[✓ 確認 (質問完了・判定)]</strong> を押してください。</>
              ) : (
                <>상황을 충분히 설명하신 후, 아래 <strong>[✓ 확인 (말씀 완료 및 판정)]</strong>을 누르시면 답을 드립니다.</>
              )}
            </p>

            <div className="grid grid-cols-3 gap-2 pt-1">
              <button
                type="button"
                onClick={finishVoiceAndSubmit}
                className="col-span-2 py-3 px-3 rounded-xl font-black text-xs bg-emerald-600 hover:bg-emerald-700 text-white shadow-md flex items-center justify-center gap-1.5 active:scale-95 transition"
              >
                <CheckCircle className="w-4 h-4 text-amber-300" />
                <span>{isJp ? '✓ 確認 (質問完了・判定)' : '✓ 확인 (말씀 완료 및 판정)'}</span>
              </button>

              <button
                type="button"
                onClick={cancelVoiceInput}
                className="py-3 px-3 rounded-xl font-black text-xs bg-stone-200 hover:bg-stone-300 text-stone-800 flex items-center justify-center gap-1 active:scale-95 transition"
              >
                <X className="w-3.5 h-3.5" />
                <span>{isJp ? 'キャンセル' : '취소'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={startVoiceInput}
              className="py-3 px-3 rounded-2xl font-black text-xs bg-stone-50 text-stone-800 border border-stone-300 hover:bg-stone-100 flex items-center justify-center gap-1.5 transition shadow-sm"
            >
              <Mic className="w-4 h-4 text-rose-600" />
              <span>{isJp ? '🎙️ 音声で質問' : '🎙️ 말로 음성 문의'}</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="py-3 px-3 rounded-2xl font-black text-xs bg-stone-50 text-stone-800 border border-stone-300 hover:bg-stone-100 flex items-center justify-center gap-1.5 transition shadow-sm"
            >
              <Camera className="w-4 h-4 text-emerald-700" />
              <span>{isJp ? '📷 現場の写真撮影/添付' : '📷 현장 사진 찍기/업로드'}</span>
            </button>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              ref={fileInputRef}
              onChange={handlePhotoUpload}
              className="hidden"
            />
          </div>
        )}

        {/* Photo Preview if uploaded */}
        {photoPreview && (
          <div className="relative rounded-2xl overflow-hidden border-2 border-emerald-500 bg-stone-900 p-1">
            <img
              src={photoPreview}
              alt={isJp ? '現場写真' : '현장 사진'}
              className="w-full h-36 object-cover rounded-xl"
            />
            <div className="absolute bottom-2 left-3 bg-black/70 backdrop-blur-sm text-white px-2 py-0.5 rounded-md text-[11px] font-bold flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>{isJp ? '現場ボール・境界写真 分析準備完了' : '현장 공·경계 사진 분석 준비 완료'}</span>
            </div>
            <button
              type="button"
              onClick={removePhoto}
              className="absolute top-2 right-2 bg-black/70 text-white p-1 rounded-full hover:bg-black"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Instant Solve Button */}
        <button
          type="button"
          onClick={() => handleInstantVerdict()}
          disabled={isAnalyzing}
          className="w-full py-4 text-base font-black bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl shadow-lg shadow-emerald-700/30 flex items-center justify-center gap-2 active:scale-95 transition"
        >
          {isAnalyzing ? (
            <span>{isJp ? '⚡ ルールソロモン分析中...' : '⚡ 룰 솔로몬 분석 중...'}</span>
          ) : (
            <>
              <span>{isJp ? '⚡ 1秒ソロモン判定を受ける (ポップアップ)' : '⚡ 1초 솔로몬 판정 받기 (팝업창)'}</span>
            </>
          )}
        </button>
      </div>

      {/* Google AdSense Slot */}
      <AdSenseSlot className="pt-1" />

      {/* Back to Home Button */}
      <div className="pt-2">
        <Link
          href="/"
          className="w-full bg-stone-900 hover:bg-stone-800 text-white font-black py-4 rounded-2xl flex items-center justify-center gap-2 text-sm shadow-md active:scale-95 transition"
        >
          <Home className="w-4 h-4 text-emerald-400" />
          <span>{isJp ? '確認完了 (ホームへ戻る)' : '확인 완료 (홈으로 복귀)'}</span>
        </Link>
      </div>

      {/* ========================================================= */}
      {/* 팝업 모달 0: 규정 분야별 질문 문항 선택 전용 팝업창 */}
      {/* OB 관련 질문 또는 타 카테고리 클릭 시 해당 분야의 문항들이 팝업으로 출력 */}
      {/* ========================================================= */}
      {isCategoryModalOpen && selectedCategoryMeta && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 animate-fadeIn"
          onClick={() => setIsCategoryModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl overflow-hidden shadow-2xl border-2 border-emerald-600 max-h-[90vh] flex flex-col animate-scaleUp"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Category Modal Header */}
            <div className="p-4 bg-gradient-to-r from-emerald-900 to-teal-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-amber-400 text-emerald-950 font-black flex items-center justify-center text-xl shadow shrink-0">
                  {selectedCategoryMeta.icon}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-black bg-amber-400 text-emerald-950 px-1.5 py-0.2 rounded-full">
                      {selectedCategoryMeta.badge}
                    </span>
                    <span className="text-[11px] text-emerald-200 font-bold">
                      {isJp ? `全 ${currentCategoryRules.length}項目` : `총 ${currentCategoryRules.length}문항`}
                    </span>
                  </div>
                  <h3 className="font-black text-sm text-white truncate pt-0.5">
                    {selectedCategoryMeta.label}
                  </h3>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsCategoryModalOpen(false)}
                className="p-1.5 rounded-full bg-emerald-950/60 hover:bg-emerald-800 text-white transition shrink-0 ml-2"
                aria-label={isJp ? '閉じる' : '닫기'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* In-Modal Senior Font Size Controller Bar */}
            <div className="px-3 py-1.5 bg-stone-50 border-b border-stone-200 flex items-center justify-between shrink-0">
              <span className="text-[11px] font-black text-stone-600 flex items-center gap-1">
                <span>🔍</span>
                <span>{isJp ? '文字サイズ' : '글자 크기'}</span>
              </span>
              <div className="flex items-center gap-0.5 bg-stone-200/80 p-0.5 rounded-xl">
                <button
                  type="button"
                  onClick={() => handleSetFontSize('normal')}
                  className={`px-2 py-0.5 rounded-lg text-xs font-black transition ${
                    fontSizeMode === 'normal'
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {isJp ? '標準' : '보통'}
                </button>
                <button
                  type="button"
                  onClick={() => handleSetFontSize('large')}
                  className={`px-2 py-0.5 rounded-lg text-xs font-black transition ${
                    fontSizeMode === 'large'
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {isJp ? '大' : '크게'}
                </button>
                <button
                  type="button"
                  onClick={() => handleSetFontSize('xlarge')}
                  className={`px-2 py-0.5 rounded-lg text-xs font-black transition ${
                    fontSizeMode === 'xlarge'
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {isJp ? '特大' : '왕글씨'}
                </button>
              </div>
            </div>

            {/* Quick Category Switcher Tabs */}
            <div className="px-3 py-2 bg-stone-100 border-b border-stone-200 overflow-x-auto flex items-center gap-1.5 scrollbar-none shrink-0">
              {RULE_CATEGORIES.map((cat) => {
                const isSelected = selectedCategory === cat.id;
                const count = activeAllRules.filter((r) => r.category === cat.id).length;
                const catShortLabel = isJp
                  ? cat.id === 'ob'
                    ? 'OB'
                    : cat.id === 'hazard_relief'
                    ? 'ハザード'
                    : cat.id === 'putting_green'
                    ? 'グリーン'
                    : cat.id === 'tee_swing'
                    ? 'ティ'
                    : cat.id === 'touch_penalty'
                    ? '衝突'
                    : 'マナー'
                  : cat.label.split(' ')[0];
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black shrink-0 transition flex items-center gap-1 ${
                      isSelected
                        ? 'bg-emerald-700 text-white shadow-xs'
                        : 'bg-white text-stone-700 hover:bg-emerald-50 border border-stone-200'
                    }`}
                  >
                    <span>{cat.icon}</span>
                    <span>{catShortLabel}</span>
                    <span
                      className={`text-[10px] px-1 rounded ${
                        isSelected
                          ? 'bg-amber-400 text-emerald-950 font-black'
                          : 'bg-stone-100 text-stone-500 font-bold'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Questions List (Scrollable) */}
            <div className="p-4 overflow-y-auto space-y-2.5 flex-1 bg-stone-50">
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 text-xs font-bold text-emerald-900 flex items-center justify-between">
                <span>{isJp ? '💡 項目をタップすると状況別マンガ図解と公式判定が開きます。' : '💡 문항을 터치하면 상황별 웹툰 도해와 공식 판정이 열립니다.'}</span>
              </div>

              <div className="space-y-2 pt-1">
                {currentCategoryRules.map((rule, idx) => (
                  <button
                    key={rule.id}
                    type="button"
                    onClick={() => openRuleModal(rule)}
                    className="w-full text-left p-3.5 rounded-2xl border-2 border-stone-200 hover:border-emerald-600 bg-white hover:bg-emerald-50/50 shadow-sm transition active:scale-[0.98] flex items-center justify-between gap-3 group cursor-pointer"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="w-7 h-7 rounded-xl bg-emerald-700 text-white font-black text-xs flex items-center justify-center shrink-0 mt-0.5 shadow-sm group-hover:bg-emerald-600">
                        Q{idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span className="text-[10px] font-black px-1.5 py-0.2 rounded bg-stone-100 text-stone-700 border border-stone-200 shrink-0">
                            {rule.categoryLabel}
                          </span>
                          <h4 className={`font-extrabold ${fsBody} text-stone-900 truncate`}>
                            {rule.title}
                          </h4>
                        </div>
                        <p className={`${fsSmall} text-stone-600 font-bold truncate`}>
                          {rule.situation}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-1">
                      <span className="text-[11px] font-black text-emerald-800 bg-emerald-50 group-hover:bg-emerald-600 group-hover:text-white px-2.5 py-1 rounded-xl transition border border-emerald-200 shadow-2xs flex items-center gap-1">
                        <span>🎨</span>
                        <span>{isJp ? 'マンガを見る' : '웹툰 보기'}</span>
                      </span>
                      <ChevronRight className="w-4 h-4 text-stone-400 group-hover:text-emerald-700 transition" />
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Modal Bottom Footer */}
            <div className="p-3 bg-white border-t border-stone-200 flex items-center justify-between gap-2 shrink-0">
              <span className="text-[11px] text-stone-500 font-bold">
                {isJp ? '(公社)日本パークゴルフ協会 公式判定基準' : '(사)대한파크골프협회 공식 판정 기준'}
              </span>
              <button
                type="button"
                onClick={() => setIsCategoryModalOpen(false)}
                className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 font-black rounded-xl text-xs transition"
              >
                {isJp ? '閉じる' : '닫기'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* 팝업 모달 1: 룰북 각 장별 세부 내용 전용 팝업창 */}
      {/* 클릭 시 해당 장의 규정 전문과 벌칙 세부 내용이 모달로 출력 */}
      {/* ========================================================= */}
      {selectedChapter && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 animate-fadeIn"
          onClick={() => setSelectedChapter(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl overflow-hidden shadow-2xl border-2 border-emerald-600 max-h-[90vh] flex flex-col animate-scaleUp"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Rulebook Chapter Header */}
            <div className="p-4 bg-gradient-to-r from-emerald-900 to-teal-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-10 h-10 rounded-xl bg-amber-400 text-emerald-950 font-black flex items-center justify-center text-xl shadow shrink-0">
                  📘
                </span>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="bg-amber-400 text-emerald-950 text-[10px] font-black px-1.5 py-0.5 rounded-full">
                      {selectedChapter.chapterNumber}
                    </span>
                    <h3 className="font-extrabold text-base text-white leading-tight truncate">
                      {selectedChapter.title}
                    </h3>
                  </div>
                  <p className="text-[11px] text-emerald-200 font-bold mt-0.5">
                    {isJp ? '(公社)日本パークゴルフ協会 公式競技規則' : '(사)대한파크골프협회 공인 경기규칙 전문'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedChapter(null)}
                className="p-1.5 rounded-full bg-emerald-950/60 hover:bg-emerald-800 text-white transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Internal Mode Switch & Font Size Bar */}
            <div className="px-4 pt-2.5 pb-2 bg-stone-50 border-b border-stone-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="grid grid-cols-2 gap-1 p-1 bg-stone-200/80 rounded-2xl flex-1">
                  <button
                    type="button"
                    onClick={() => setChapterModalMode('webtoon')}
                    className={`py-1.5 px-2 rounded-xl text-xs font-black flex items-center justify-center gap-1 transition ${
                      chapterModalMode === 'webtoon'
                        ? 'bg-emerald-700 text-white shadow-sm'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <span>{isJp ? '🎨 マンガ' : '🎨 만화'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setChapterModalMode('articles')}
                    className={`py-1.5 px-2 rounded-xl text-xs font-black flex items-center justify-center gap-1 transition ${
                      chapterModalMode === 'articles'
                        ? 'bg-emerald-700 text-white shadow-sm'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <span>{isJp ? '📜 原文' : '📜 원문'}</span>
                  </button>
                </div>

                {/* In-Modal Font Size Switcher */}
                <div className="flex items-center gap-0.5 bg-stone-200/80 p-1 rounded-2xl shrink-0">
                  <button
                    type="button"
                    onClick={() => handleSetFontSize('normal')}
                    className={`px-2 py-1 rounded-xl text-xs font-black transition ${
                      fontSizeMode === 'normal'
                        ? 'bg-emerald-700 text-white shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {isJp ? '標準' : '보통'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetFontSize('large')}
                    className={`px-2 py-1 rounded-xl text-xs font-black transition ${
                      fontSizeMode === 'large'
                        ? 'bg-emerald-700 text-white shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {isJp ? '大' : '크게'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetFontSize('xlarge')}
                    className={`px-2 py-1 rounded-xl text-xs font-black transition ${
                      fontSizeMode === 'xlarge'
                        ? 'bg-emerald-700 text-white shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {isJp ? '特大' : '왕글씨'}
                  </button>
                </div>
              </div>
            </div>

            {/* Chapter Modal Content (Scrollable) */}
            <div ref={chapterScrollRef} className="p-4 overflow-y-auto space-y-3.5 flex-1">
              {/* 1. 파키 만화 웹툰 모드 */}
              {chapterModalMode === 'webtoon' && (() => {
                const currentWebtoon = getChapterWebtoon(selectedChapter.id, isJp);
                return (
                  <div className="space-y-4">
                    {/* Webtoon Intro Card */}
                    <div className="bg-gradient-to-r from-emerald-800 via-emerald-700 to-teal-800 text-white p-3.5 rounded-2xl shadow-sm space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black bg-amber-400 text-emerald-950 px-2 py-0.5 rounded-full">
                          {isJp ? 'パキと一緒に学ぶ公式マンガ' : '파키와 함께하는 룰북 만화'}
                        </span>
                        <span className="text-[11px] text-emerald-100 font-bold">
                          {currentWebtoon ? (isJp ? `全 ${currentWebtoon.totalCuts}コマ完結` : `총 ${currentWebtoon.totalCuts}컷 완결`) : (isJp ? 'マンガ' : '만화')}
                        </span>
                      </div>
                      <h4 className="font-black text-sm text-white pt-0.5">
                        {currentWebtoon?.subtitle || selectedChapter.summary}
                      </h4>
                    </div>

                    {/* Webtoon Cuts List */}
                    {currentWebtoon?.cuts.map((cut, cIdx) => {
                      const badgeBg =
                        cut.badgeType === 'safe'
                          ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                          : cut.badgeType === 'penalty'
                          ? 'bg-rose-100 text-rose-900 border-rose-300'
                          : cut.badgeType === 'caution'
                          ? 'bg-amber-100 text-amber-950 border-amber-300'
                          : 'bg-sky-100 text-sky-900 border-sky-300';

                      return (
                        <div key={cut.cutNumber} className="space-y-2">
                          <div
                            id={`cut-${selectedChapter.id}-${cut.cutNumber}`}
                            className="bg-stone-50 border-2 border-emerald-200 rounded-3xl overflow-hidden shadow-sm space-y-3 p-3.5 scroll-mt-2"
                          >
                            {/* Cut Header */}
                            <div className="flex items-center justify-between border-b border-stone-200 pb-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="w-6 h-6 rounded-lg bg-emerald-800 text-white text-xs font-black flex items-center justify-center shrink-0">
                                  {cut.cutNumber}
                                </span>
                                <h5 className="font-extrabold text-xs text-stone-900 truncate">
                                  {cut.title}
                                </h5>
                              </div>
                              <span
                                className={`text-[10px] font-black px-2 py-0.5 rounded-full border shrink-0 ${badgeBg}`}
                              >
                                {cut.badge}
                              </span>
                            </div>

                            {/* Situation description */}
                            <div className={`bg-white rounded-xl p-2.5 border border-stone-200 ${fsBody} font-bold text-stone-700 flex items-start gap-2`}>
                              <span className="text-sm shrink-0">🤔</span>
                              <span className="break-keep leading-relaxed">
                                <strong className="text-stone-900">{isJp ? '状況:' : '상황:'}</strong> {cut.situation}
                              </span>
                            </div>

                            {/* Situation-Specific Official Vector Webtoon Diagram */}
                            <div className="space-y-1.5">
                              <ChapterCutDiagram
                                chapterId={selectedChapter.id}
                                cutNumber={cut.cutNumber}
                                isJp={isJp}
                              />
                            </div>

                            {/* Parky Speech Bubble */}
                            <div className="bg-emerald-50 border-2 border-emerald-300 rounded-2xl p-3 shadow-sm">
                              <div className="flex items-center gap-1.5 text-emerald-950 font-black text-xs mb-1">
                                <span className="text-base">📢</span>
                                <span>{isJp ? '📢 パキの判定ワンポイント！' : '📢 파키의 판정 한마디!'}</span>
                              </div>
                              <p className={`${fsBody} text-emerald-950 font-extrabold leading-relaxed break-keep`}>
                                "{cut.parkyDialogue}"
                              </p>
                            </div>

                            {/* Official Verdict / Penalty Banner */}
                            <div className="bg-amber-50 border border-amber-300 rounded-xl p-2.5 space-y-1">
                              <div className={`${fsBody} font-black text-amber-950 flex items-center gap-1`}>
                                <span>⚖️</span>
                                <span>{isJp ? `公式判定: ${cut.verdict}` : `공식 판정: ${cut.verdict}`}</span>
                              </div>
                              {cut.penaltyText && (
                                <div className={`${fsSmall} font-extrabold text-rose-700 flex items-center gap-1`}>
                                  <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                  <span>{isJp ? `罰則: ${cut.penaltyText}` : `벌칙: ${cut.penaltyText}`}</span>
                                </div>
                              )}
                            </div>

                            {/* Key Point Box */}
                            <div className={`bg-white rounded-xl p-2.5 ${fsSmall} font-bold text-stone-700 flex items-start gap-1.5 border border-stone-200`}>
                              <span className="text-xs shrink-0">💡</span>
                              <span className="break-keep leading-relaxed">
                                <strong>{isJp ? '重要ポイント:' : '핵심 요약:'}</strong> {cut.keyPoint}
                              </span>
                            </div>

                            {/* Article Reference */}
                            <div className={`${fsSmall} font-bold text-stone-500 flex items-center gap-1 px-1`}>
                              <span>📜</span>
                              <span>{cut.article}</span>
                            </div>
                          </div>

                          {/* 다음 컷 보기 버튼 (마지막 컷이 아닐 때) */}
                          {cIdx < (currentWebtoon?.cuts.length ?? 0) - 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const nextCutElem = document.getElementById(
                                   `cut-${selectedChapter.id}-${cut.cutNumber + 1}`
                                );
                                if (nextCutElem) {
                                  nextCutElem.scrollIntoView({
                                    behavior: 'smooth',
                                    block: 'start',
                                  });
                                }
                              }}
                              className="w-full py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-extrabold rounded-2xl text-xs border border-emerald-300 flex items-center justify-center gap-1.5 transition active:scale-98 shadow-2xs"
                            >
                              <span>{isJp ? `次のコマを見る (第${cut.cutNumber + 1}コマ)` : `다음 컷 보기 (제${cut.cutNumber + 1}컷)`}</span>
                              <ChevronDown className="w-4 h-4 text-emerald-700 animate-bounce" />
                            </button>
                          )}
                        </div>
                      );
                    })}

                    {/* 완독 축하 & 다음 회 / 이전 회 / 원문으로 돌아가기 버튼 카드 */}
                    <div className="bg-gradient-to-br from-emerald-950 via-teal-950 to-stone-900 text-white rounded-3xl p-4 text-center space-y-3 shadow-md border-2 border-emerald-500/50">
                      <div className="inline-flex items-center gap-1.5 bg-amber-400 text-emerald-950 px-3 py-1 rounded-full text-xs font-black">
                        <span>🎉</span>
                        <span>{isJp ? `${selectedChapter.chapterNumber} 読了！` : `${selectedChapter.chapterNumber} 완독 완료!`}</span>
                      </div>

                      <p className="text-xs text-emerald-100 font-bold">
                        {nextChapter
                          ? (isJp ? `次の話: ${nextChapter.chapterNumber} · ${nextChapter.title}` : `다음 이야기: ${nextChapter.chapterNumber} · ${nextChapter.title}`)
                          : (isJp ? 'すべての公式マンガ規則を読了しました！' : '축하합니다! 제8장까지 모든 파키 만화 규칙을 완독하셨습니다!')}
                      </p>

                      <div className="flex flex-col gap-2 pt-1">
                        {/* 다음 회 보기 큰 버튼 */}
                        {nextChapter && (
                          <button
                            type="button"
                            onClick={() => handleGoToChapter(nextChapter)}
                            className="w-full py-3.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-500 hover:to-amber-600 text-emerald-950 font-black rounded-2xl text-sm shadow-md flex items-center justify-center gap-2 active:scale-95 transition"
                          >
                            <span>{isJp ? `次の話を見る ▶ (${nextChapter.chapterNumber} ${nextChapter.title})` : `다음 회 보기 ▶ (${nextChapter.chapterNumber} ${nextChapter.title})`}</span>
                            <ChevronRight className="w-4 h-4 text-emerald-950" />
                          </button>
                        )}

                        <div className="grid grid-cols-2 gap-2">
                          {/* 원문으로 돌아가기 버튼 */}
                          <button
                            type="button"
                            onClick={() => setChapterModalMode('articles')}
                            className="py-2.5 px-3 bg-white/15 hover:bg-white/25 text-white font-black rounded-xl text-xs border border-white/20 flex items-center justify-center gap-1.5 transition"
                          >
                            <span>📜</span>
                            <span>{isJp ? '原文へ切り替え' : '원문으로 돌아가기'}</span>
                          </button>

                          {/* 이전 회 보기 버튼 */}
                          {prevChapter ? (
                            <button
                              type="button"
                              onClick={() => handleGoToChapter(prevChapter)}
                              className="py-2.5 px-3 bg-white/10 hover:bg-white/20 text-emerald-200 font-black rounded-xl text-xs border border-white/15 flex items-center justify-center gap-1.5 transition"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" />
                              <span>{isJp ? `前の話 (${prevChapter.chapterNumber})` : `이전 회 (${prevChapter.chapterNumber})`}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setSelectedChapter(null)}
                              className="py-2.5 px-3 bg-white/10 hover:bg-white/20 text-stone-300 font-black rounded-xl text-xs border border-white/15 flex items-center justify-center gap-1.5 transition"
                            >
                              <span>{isJp ? '一覧へ' : '목록으로'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* 2. 기존 법조문 원문 읽기 모드 */}
              {chapterModalMode === 'articles' && (
                <div className="space-y-3.5">
                  {/* Chapter Header Info */}
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span className="bg-emerald-700 text-white text-[10px] font-black px-2 py-0.5 rounded-full">
                        {isJp ? `${selectedChapter.chapterNumber} 概要` : `${selectedChapter.chapterNumber} 개요`}
                      </span>
                      <h4 className={`${fsTitle} font-black text-emerald-950`}>
                        {selectedChapter.title}
                      </h4>
                    </div>
                    <p className={`${fsBody} text-emerald-900 font-bold mt-1 leading-relaxed break-keep`}>
                      {selectedChapter.summary}
                    </p>
                  </div>

                  {/* Switch to webtoon prompt button */}
                  <button
                    type="button"
                    onClick={() => setChapterModalMode('webtoon')}
                    className="w-full py-2.5 bg-gradient-to-r from-emerald-600 to-teal-700 text-white font-black rounded-2xl text-xs shadow-sm flex items-center justify-center gap-1.5 transition"
                  >
                    <span>🎨</span>
                    <span>{isJp ? 'この章のパキ公式マンガを見る' : '이 장의 파키 만화 웹툰으로 보기'}</span>
                  </button>

                  {/* Articles in Chapter */}
                  <div className="space-y-3">
                    {selectedChapter.articles.map((art, aIdx) => (
                      <div
                        key={aIdx}
                        className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 space-y-2 shadow-sm"
                      >
                        <div className="flex items-center justify-between border-b border-stone-200 pb-1.5">
                          <h5 className={`font-extrabold ${fsBody} text-stone-900 flex items-center gap-1.5`}>
                            <span className="text-emerald-700">📜</span>
                            <span>{art.articleNumber}</span>
                            <span className="text-stone-500 font-bold">· {art.title}</span>
                          </h5>
                        </div>

                        <div className={`${fsArticle} text-stone-800 font-medium break-keep whitespace-pre-line`}>
                          {art.content}
                        </div>

                        {art.penaltyNote && (
                          <div className={`bg-rose-50 border border-rose-200 rounded-xl px-2.5 py-1 ${fsSmall} font-black text-rose-800 flex items-center gap-1`}>
                            <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                            <span>{isJp ? `違反時の罰則: ${art.penaltyNote}` : `위반 시 벌칙: ${art.penaltyNote}`}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* 원문 하단 네비게이션 */}
                  <div className="pt-2 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setChapterModalMode('webtoon')}
                        className="py-3 px-3 bg-gradient-to-r from-emerald-600 to-teal-700 text-white font-black rounded-2xl text-xs shadow-sm flex items-center justify-center gap-1.5 transition"
                      >
                        <span>🎨</span>
                        <span>{isJp ? 'パキ公式マンガ' : '파키 만화 웹툰'}</span>
                      </button>

                      {nextChapter ? (
                        <button
                          type="button"
                          onClick={() => handleGoToChapter(nextChapter)}
                          className="py-3 px-3 bg-amber-400 hover:bg-amber-500 text-emerald-950 font-black rounded-2xl text-xs shadow-sm flex items-center justify-center gap-1 transition"
                        >
                          <span>{isJp ? `次の章 (${nextChapter.chapterNumber}) ▶` : `다음 회 (${nextChapter.chapterNumber}) ▶`}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSelectedChapter(null)}
                          className="py-3 px-3 bg-stone-200 hover:bg-stone-300 text-stone-800 font-black rounded-2xl text-xs flex items-center justify-center gap-1 transition"
                        >
                          <span>{isJp ? '一覧へ戻る' : '목록으로 복귀'}</span>
                        </button>
                      )}
                    </div>

                    {prevChapter && (
                      <button
                        type="button"
                        onClick={() => handleGoToChapter(prevChapter)}
                        className="w-full py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold rounded-xl text-xs border border-stone-300 flex items-center justify-center gap-1 transition"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>{isJp ? `前の章 (${prevChapter.chapterNumber} · ${prevChapter.title})` : `이전 회 (${prevChapter.chapterNumber} · ${prevChapter.title})`}</span>
                      </button>
                    )}
                  </div>

                  {/* Official External Link Note */}
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-xs text-amber-900 font-bold flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Info className="w-4 h-4 text-amber-700 shrink-0" />
                      <span className="truncate">{isJp ? '協会公式サイト 競技規則室' : '협회 공식 웹사이트 규정실 바로가기'}</span>
                    </div>
                    <a
                      href={isJp ? 'https://www.parkgolf.or.jp' : 'https://kpga.or.kr'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 bg-amber-400 hover:bg-amber-500 text-emerald-950 font-black rounded-lg text-[11px] shrink-0 flex items-center gap-1"
                    >
                      <span>{isJp ? 'parkgolf.or.jp' : 'kpga.or.kr'}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Navigation Footer */}
            <div className="p-3 border-t border-stone-200 bg-stone-50 space-y-2 shrink-0">
              <div className="flex items-center gap-2">
                {prevChapter ? (
                  <button
                    type="button"
                    onClick={() => handleGoToChapter(prevChapter)}
                    className="flex-1 py-2.5 px-2 rounded-2xl font-black text-xs bg-white hover:bg-stone-100 text-stone-800 border border-stone-300 shadow-2xs flex items-center justify-center gap-1 active:scale-95 transition"
                  >
                    <ChevronLeft className="w-4 h-4 text-emerald-800 shrink-0" />
                    <span className="truncate">{isJp ? `前の話 (${prevChapter.chapterNumber})` : `이전 회 (${prevChapter.chapterNumber})`}</span>
                  </button>
                ) : (
                  <div className="flex-1" />
                )}

                {/* 원문으로 돌아가기 / 만화로 돌아가기 전환 버튼 */}
                <button
                  type="button"
                  onClick={() =>
                    setChapterModalMode(chapterModalMode === 'webtoon' ? 'articles' : 'webtoon')
                  }
                  className="py-2.5 px-3 rounded-2xl font-black text-xs bg-emerald-100/90 hover:bg-emerald-200 text-emerald-950 border border-emerald-300 shadow-2xs flex items-center justify-center gap-1.5 active:scale-95 transition shrink-0"
                >
                  {chapterModalMode === 'webtoon' ? (
                    <>
                      <span>📜</span>
                      <span>{isJp ? '原文へ切り替え' : '원문으로 돌아가기'}</span>
                    </>
                  ) : (
                    <>
                      <span>🎨</span>
                      <span>{isJp ? 'マンガへ切り替え' : '만화로 돌아가기'}</span>
                    </>
                  )}
                </button>

                {nextChapter ? (
                  <button
                    type="button"
                    onClick={() => handleGoToChapter(nextChapter)}
                    className="flex-1 py-2.5 px-2 rounded-2xl font-black text-xs bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-800 hover:to-teal-800 text-white shadow-sm flex items-center justify-center gap-1 active:scale-95 transition"
                  >
                    <span className="truncate">{isJp ? `次の話 (${nextChapter.chapterNumber})` : `다음 회 (${nextChapter.chapterNumber})`}</span>
                    <ChevronRight className="w-4 h-4 text-amber-300 shrink-0" />
                  </button>
                ) : (
                  <div className="flex-1" />
                )}
              </div>

              {/* 닫기 (목록으로 돌아가기) */}
              <button
                type="button"
                onClick={() => setSelectedChapter(null)}
                className="w-full py-2.5 rounded-xl font-bold text-xs bg-stone-200 hover:bg-stone-300 text-stone-700 flex items-center justify-center gap-1 active:scale-95 transition"
              >
                <X className="w-3.5 h-3.5 text-stone-500" />
                <span>{isJp ? '閉じる (一覧へ戻る)' : '닫기 (목록으로 돌아가기)'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* 팝업 모달 2: 질문 판정 결과 전용 팝업창 (솔로몬 판정) */}
      {/* ========================================================= */}
      {showModal && activeVerdict && (
        <div
          className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 animate-fadeIn"
          onClick={closeModal}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl overflow-hidden shadow-2xl border-2 border-emerald-600 max-h-[90vh] flex flex-col animate-scaleUp"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-4 bg-emerald-800 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src="/parky.jpg"
                  alt="경기위원 파키"
                  className="w-10 h-10 rounded-full object-cover border-2 border-amber-300 shadow shrink-0"
                />
                <div>
                  <h3 className="font-extrabold text-base text-white leading-tight flex items-center gap-1.5">
                    <span>{isJp ? 'パキのルール判定ソロモン' : '파키의 룰 솔로몬 판정'}</span>
                    <span className="text-[10px] bg-amber-400 text-emerald-950 font-black px-1.5 py-0.5 rounded-full">
                      {isJp ? '公式規則' : '공인 규정'}
                    </span>
                  </h3>
                  <p className="text-[11px] text-emerald-200 font-bold">
                    {isJp ? '(公社)日本パークゴルフ協会 公式競技規則 準拠' : '대한파크골프협회 경기규칙 준거 판정'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={closeModal}
                className="p-1.5 rounded-full bg-emerald-900/60 hover:bg-emerald-700 text-white transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Internal Mode Switch & Font Size Bar */}
            <div className="px-4 pt-2.5 pb-2 bg-stone-50 border-b border-stone-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="grid grid-cols-2 gap-1 p-1 bg-stone-200/80 rounded-2xl flex-1">
                  <button
                    type="button"
                    onClick={() => setQaModalMode('webtoon')}
                    className={`py-1.5 px-2 rounded-xl text-xs font-black flex items-center justify-center gap-1 transition ${
                      qaModalMode === 'webtoon'
                        ? 'bg-emerald-700 text-white shadow-sm'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <span>{isJp ? '🎨 マンガ判定' : '🎨 웹툰 판정'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQaModalMode('text')}
                    className={`py-1.5 px-2 rounded-xl text-xs font-black flex items-center justify-center gap-1 transition ${
                      qaModalMode === 'text'
                        ? 'bg-emerald-700 text-white shadow-sm'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <span>{isJp ? '📜 詳細判定' : '📜 상세 판정'}</span>
                  </button>
                </div>

                {/* In-Modal Font Size Switcher */}
                <div className="flex items-center gap-0.5 bg-stone-200/80 p-1 rounded-2xl shrink-0">
                  <button
                    type="button"
                    onClick={() => handleSetFontSize('normal')}
                    className={`px-2 py-1 rounded-xl text-xs font-black transition ${
                      fontSizeMode === 'normal'
                        ? 'bg-emerald-700 text-white shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {isJp ? '標準' : '보통'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetFontSize('large')}
                    className={`px-2 py-1 rounded-xl text-xs font-black transition ${
                      fontSizeMode === 'large'
                        ? 'bg-emerald-700 text-white shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {isJp ? '大' : '크게'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetFontSize('xlarge')}
                    className={`px-2 py-1 rounded-xl text-xs font-black transition ${
                      fontSizeMode === 'xlarge'
                        ? 'bg-emerald-700 text-white shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {isJp ? '特大' : '왕글씨'}
                  </button>
                </div>
              </div>
            </div>

            {/* Modal Body (Scrollable) */}
            <div ref={qaScrollRef} className="p-4 overflow-y-auto space-y-3.5 flex-1">
              {/* 1. 파키 웹툰 판정 모드 */}
              {qaModalMode === 'webtoon' && (
                <div className="space-y-3.5">
                  {/* Question Situation Header */}
                  <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 space-y-1.5 shadow-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black bg-emerald-700 text-white px-2 py-0.5 rounded-full">
                        {activeVerdict.categoryLabel || (isJp ? '公式規則の質疑' : '공인 규정 질의')}
                        {currentQuestionIndex >= 0 ? (isJp ? ` · 第${currentQuestionIndex + 1}問` : ` · 제${currentQuestionIndex + 1}문항`) : ''}
                      </span>
                      {currentQuestionIndex >= 0 && (
                        <span className="text-[11px] font-bold text-stone-500">
                          {isJp ? `全 ${currentCategoryQuestions.length}問中 ${currentQuestionIndex + 1}番` : `총 ${currentCategoryQuestions.length}문항 중 ${currentQuestionIndex + 1}번`}
                        </span>
                      )}
                    </div>
                    <h4 className={`${fsTitle} font-extrabold text-stone-900 leading-snug pt-0.5`}>
                      {activeVerdict.title}
                    </h4>
                    <div className={`bg-white rounded-xl p-2.5 border border-stone-200 ${fsBody} font-bold text-stone-700 flex items-start gap-1.5`}>
                      <span className="text-sm shrink-0">🤔</span>
                      <span className="break-keep leading-relaxed">
                        <strong className="text-stone-900">{isJp ? '状況:' : '상황:'}</strong> {activeVerdict.situation}
                      </span>
                    </div>
                  </div>

                  {/* Precise Situation Diagram (SVG Graphic) */}
                  <RuleSituationDiagram
                    ruleId={activeVerdict.id}
                    category={activeVerdict.category}
                    isJp={isJp}
                  />

                  {/* Parky Speech Bubble */}
                  <div className="bg-emerald-50 border-2 border-emerald-300 rounded-2xl p-3.5 shadow-sm space-y-1">
                    <div className="flex items-center gap-1.5 text-emerald-950 font-black text-xs">
                      <span className="text-base">📢</span>
                      <span>{isJp ? '📢 パキの判定ワンポイント！' : '📢 파키의 판정 한마디!'}</span>
                    </div>
                    <p className={`${fsBody} text-emerald-950 font-extrabold leading-relaxed break-keep`}>
                      "{activeVerdict.voiceAnswer || activeVerdict.verdict}"
                    </p>
                  </div>

                  {/* Verdict Highlight Box */}
                  <div className="bg-emerald-600 text-white p-3.5 rounded-2xl shadow-md space-y-1">
                    <div className={`${fsSmall} font-bold text-emerald-100 flex items-center gap-1`}>
                      <CheckCircle className="w-4 h-4 text-amber-300" />
                      <span>{isJp ? '最終ソロモン判定結果' : '최종 솔로몬 판정 결론'}</span>
                    </div>
                    <div className={`${fontSizeMode === 'xlarge' ? 'text-xl' : fontSizeMode === 'large' ? 'text-lg' : 'text-base'} font-black leading-snug tracking-tight text-white`}>
                      {activeVerdict.verdict}
                    </div>
                  </div>

                  {/* Penalty Status */}
                  <div className="flex items-center justify-between bg-stone-100 px-3.5 py-2.5 rounded-xl border border-stone-200">
                    <span className={`${fsBody} font-black text-stone-700`}>{isJp ? '罰打の有無:' : '벌타 유무:'}</span>
                    <span
                      className={`${fsBody} font-black px-2.5 py-1 rounded-lg ${
                        activeVerdict.penalty.includes('벌타 없음') || activeVerdict.penalty.includes('무벌') || activeVerdict.penalty.includes('無罰') || activeVerdict.penalty.includes('なし')
                          ? 'bg-emerald-600 text-white'
                          : 'bg-rose-600 text-white'
                      }`}
                    >
                      {activeVerdict.penalty}
                    </span>
                  </div>

                  {/* Procedure */}
                  <div className="bg-white p-3.5 rounded-2xl border-2 border-stone-200 space-y-1">
                    <div className={`${fsBody} font-black text-stone-900 flex items-center gap-1`}>
                      <span>{isJp ? '📌 現場での処置手順:' : '📌 현장 진행 및 처리 절차:'}</span>
                    </div>
                    <p className={`${fsBody} text-stone-800 font-bold leading-relaxed break-keep`}>
                      {activeVerdict.procedure}
                    </p>
                  </div>

                  {/* Official Association Regulation Rule Text Box */}
                  {(activeVerdict.officialArticle || activeVerdict.officialRuleText) && (
                    <div className={`bg-amber-50/90 border border-amber-300 rounded-2xl p-3 ${fsSmall} text-amber-950 font-bold space-y-1`}>
                      <div className="flex items-center justify-between">
                        <span className="text-amber-900 font-extrabold">
                          {isJp ? `📜 公式条文: ${activeVerdict.officialArticle}` : `📜 공식 조항: ${activeVerdict.officialArticle}`}
                        </span>
                      </div>
                      {activeVerdict.officialRuleText && (
                        <p className={`${fsSmall} text-stone-700 italic mt-0.5`}>
                          &ldquo;{activeVerdict.officialRuleText}&rdquo;
                        </p>
                      )}
                    </div>
                  )}

                  {/* Question Completion & Next Question Banner */}
                  <div className="bg-gradient-to-br from-emerald-950 via-teal-950 to-stone-900 text-white rounded-3xl p-4 text-center space-y-3 shadow-md border-2 border-emerald-500/50">
                    <div className="inline-flex items-center gap-1.5 bg-amber-400 text-emerald-950 px-3 py-1 rounded-full text-xs font-black">
                      <span>✔</span>
                      <span>
                        {currentQuestionIndex >= 0
                          ? (isJp ? `第${currentQuestionIndex + 1}問 確認完了` : `제${currentQuestionIndex + 1}문항 확인 완료`)
                          : (isJp ? '判定確認完了' : '판정 확인 완료')}
                      </span>
                    </div>

                    <p className="text-xs text-emerald-100 font-bold">
                      {nextQuestion
                        ? (isJp ? `次の質問: 第${currentQuestionIndex + 2}問 · ${nextQuestion.title}` : `다음 질문: 제${currentQuestionIndex + 2}문항 · ${nextQuestion.title}`)
                        : (isJp ? 'この分野のすべての判定質問を確認しました！' : '이 분야의 모든 판정 질문을 확인하셨습니다!')}
                    </p>

                    <div className="flex flex-col gap-2 pt-1">
                      {/* 다음 문항 보기 큰 버튼 */}
                      {nextQuestion && (
                        <button
                          type="button"
                          onClick={() => handleGoToQuestion(nextQuestion)}
                          className="w-full py-3.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-500 hover:to-amber-600 text-emerald-950 font-black rounded-2xl text-sm shadow-md flex items-center justify-center gap-2 active:scale-95 transition"
                        >
                          <span>{isJp ? `次の項目を見る ▶ (第${currentQuestionIndex + 2}番)` : `다음 문항 보기 ▶ (제${currentQuestionIndex + 2}번)`}</span>
                          <ChevronRight className="w-4 h-4 text-emerald-950" />
                        </button>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        {/* 원문 판정으로 돌아가기 버튼 */}
                        <button
                          type="button"
                          onClick={() => setQaModalMode('text')}
                          className="py-2.5 px-3 bg-white/15 hover:bg-white/25 text-white font-black rounded-xl text-xs border border-white/20 flex items-center justify-center gap-1.5 transition"
                        >
                          <span>📜</span>
                          <span>{isJp ? '原文判定へ' : '원문 판정으로'}</span>
                        </button>

                        {/* 이전 문항 보기 버튼 */}
                        {prevQuestion ? (
                          <button
                            type="button"
                            onClick={() => handleGoToQuestion(prevQuestion)}
                            className="py-2.5 px-3 bg-white/10 hover:bg-white/20 text-emerald-200 font-black rounded-xl text-xs border border-white/15 flex items-center justify-center gap-1.5 transition"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                            <span>{isJp ? `前の項目 (第${currentQuestionIndex}番)` : `이전 문항 (제${currentQuestionIndex}번)`}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={closeModal}
                            className="py-2.5 px-3 bg-white/10 hover:bg-white/20 text-stone-300 font-black rounded-xl text-xs border border-white/15 flex items-center justify-center gap-1.5 transition"
                          >
                            <span>{isJp ? '一覧へ' : '목록으로'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Speaker TTS Read Aloud Button */}
                  <button
                    type="button"
                    onClick={() => speakVerdict(activeVerdict)}
                    className={`w-full py-3 px-3 rounded-2xl font-black text-xs flex items-center justify-center gap-2 transition shadow ${
                      isSpeaking
                        ? 'bg-rose-600 text-white animate-pulse'
                        : 'bg-stone-800 hover:bg-stone-900 text-white'
                    }`}
                  >
                    <Volume2 className="w-4 h-4" />
                    <span>
                      {isSpeaking
                        ? (isJp ? '🔊 音声読み上げ中... (タップで停止)' : '🔊 음성 낭독 중... (터치 시 중단)')
                        : (isJp ? '🔊 同伴者にスピーカーで判定を読み上げる' : '🔊 동반자에게 스피커로 판정 읽어주기')}
                    </span>
                  </button>
                </div>
              )}

              {/* 2. 상세 법조문 판정 모드 */}
              {qaModalMode === 'text' && (
                <div className="space-y-3.5">
                  {/* Switch to webtoon prompt button */}
                  <button
                    type="button"
                    onClick={() => setQaModalMode('webtoon')}
                    className="w-full py-2.5 bg-gradient-to-r from-emerald-600 to-teal-700 text-white font-black rounded-2xl text-xs shadow-sm flex items-center justify-center gap-1.5 transition"
                  >
                    <span>🎨</span>
                    <span>{isJp ? '🎨 状況イラスト付きパキのマンガ判定を見る' : '🎨 상황 삽화가 포함된 파키 웹툰 판정으로 보기'}</span>
                  </button>

                  {/* Question Situation */}
                  <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 space-y-1">
                    <div className={`${fsSmall} font-black text-emerald-800 flex items-center gap-1`}>
                      <span>{isJp ? '質問状況:' : '질문 상황:'}</span>
                    </div>
                    <div className={`${fsTitle} font-extrabold text-stone-900 leading-snug`}>
                      {activeVerdict.title}
                    </div>
                    <p className={`${fsBody} text-stone-600 font-bold mt-1 leading-relaxed break-keep`}>
                      {activeVerdict.situation}
                    </p>
                  </div>

                  {/* Verdict Highlight Box */}
                  <div className="bg-emerald-600 text-white p-4 rounded-2xl shadow-md space-y-1">
                    <div className={`${fsSmall} font-bold text-emerald-100 flex items-center gap-1`}>
                      <CheckCircle className="w-4 h-4 text-amber-300" />
                      <span>{isJp ? '最終ソロモン判定結果' : '최종 솔로몬 판정 결론'}</span>
                    </div>
                    <div className={`${fontSizeMode === 'xlarge' ? 'text-2xl' : fontSizeMode === 'large' ? 'text-xl' : 'text-lg'} font-black leading-snug tracking-tight text-white`}>
                      {activeVerdict.verdict}
                    </div>
                  </div>

                  {/* Penalty Status */}
                  <div className="flex items-center justify-between bg-stone-100 px-3.5 py-2.5 rounded-xl border border-stone-200">
                    <span className={`${fsBody} font-black text-stone-700`}>{isJp ? '罰打の有無:' : '벌타 유무:'}</span>
                    <span
                      className={`${fsBody} font-black px-2.5 py-1 rounded-lg ${
                        activeVerdict.penalty.includes('벌타 없음') || activeVerdict.penalty.includes('무벌') || activeVerdict.penalty.includes('無罰') || activeVerdict.penalty.includes('なし')
                          ? 'bg-emerald-600 text-white'
                          : 'bg-rose-600 text-white'
                      }`}
                    >
                      {activeVerdict.penalty}
                    </span>
                  </div>

                  {/* Procedure */}
                  <div className="bg-white p-3.5 rounded-2xl border-2 border-stone-200 space-y-1">
                    <div className={`${fsBody} font-black text-stone-900 flex items-center gap-1`}>
                      <span>{isJp ? '📌 現場での処置手順:' : '📌 현장 진행 및 처리 절차:'}</span>
                    </div>
                    <p className={`${fsArticle} text-stone-800 font-bold break-keep`}>
                      {activeVerdict.procedure}
                    </p>
                  </div>

                  {/* Official Association Regulation Rule Text Box */}
                  {(activeVerdict.officialArticle || activeVerdict.officialRuleText) && (
                    <div className="bg-amber-50/90 border-2 border-amber-300 rounded-2xl p-3.5 space-y-2 shadow-sm">
                      <div className="flex items-center justify-between gap-1.5 border-b border-amber-200/90 pb-2">
                        <div className={`flex items-center gap-1.5 text-amber-950 font-black ${fsBody}`}>
                          <span className="text-base">📜</span>
                          <span>{isJp ? '(公社)日本パークゴルフ協会 公式競技規則' : '(사)대한파크골프협회 공식 경기규정'}</span>
                        </div>
                        {activeVerdict.officialArticle && (
                          <span className={`${fsSmall} font-black bg-amber-200 text-amber-950 px-2 py-0.5 rounded-lg border border-amber-400`}>
                            {activeVerdict.officialArticle}
                          </span>
                        )}
                      </div>
                      {activeVerdict.officialRuleText && (
                        <div className={`bg-white/95 p-3 rounded-xl border border-amber-200 text-stone-800 ${fsArticle} font-semibold break-keep space-y-1`}>
                          <div className={`${fsSmall} font-black text-amber-800 flex items-center gap-1`}>
                            <span>{isJp ? '【公式規則条文 原文】' : '【공인 규정 조항 원문】'}</span>
                          </div>
                          <p className="text-stone-700 italic">
                            &ldquo;{activeVerdict.officialRuleText}&rdquo;
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Speaker TTS Read Aloud Button */}
                  <button
                    type="button"
                    onClick={() => speakVerdict(activeVerdict)}
                    className={`w-full py-3 px-3 rounded-2xl font-black text-xs flex items-center justify-center gap-2 transition shadow ${
                      isSpeaking
                        ? 'bg-rose-600 text-white animate-pulse'
                        : 'bg-stone-800 hover:bg-stone-900 text-white'
                    }`}
                  >
                    <Volume2 className="w-4 h-4" />
                    <span>
                      {isSpeaking
                        ? (isJp ? '🔊 音声読み上げ中... (タップで停止)' : '🔊 음성 낭독 중... (터치 시 중단)')
                        : (isJp ? '🔊 同伴者にスピーカーで判定を読み上げる' : '🔊 동반자에게 스피커로 판정 읽어주기')}
                    </span>
                  </button>

                  {/* 원문 하단 문항 이동 버튼 */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {prevQuestion ? (
                      <button
                        type="button"
                        onClick={() => handleGoToQuestion(prevQuestion)}
                        className="py-2.5 px-3 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold rounded-xl text-xs border border-stone-300 flex items-center justify-center gap-1 transition"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>{isJp ? '前の項目' : '이전 문항'}</span>
                      </button>
                    ) : (
                      <div />
                    )}

                    {nextQuestion && (
                      <button
                        type="button"
                        onClick={() => handleGoToQuestion(nextQuestion)}
                        className="py-2.5 px-3 bg-emerald-700 hover:bg-emerald-800 text-white font-black rounded-xl text-xs shadow flex items-center justify-center gap-1 transition"
                      >
                        <span>{isJp ? '次の項目 ▶' : '다음 문항 ▶'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Navigation Footer */}
            <div className="p-3 border-t border-stone-200 bg-stone-50 space-y-2 shrink-0">
              <div className="flex items-center gap-2">
                {prevQuestion ? (
                  <button
                    type="button"
                    onClick={() => handleGoToQuestion(prevQuestion)}
                    className="flex-1 py-2.5 px-2 rounded-2xl font-black text-xs bg-white hover:bg-stone-100 text-stone-800 border border-stone-300 shadow-2xs flex items-center justify-center gap-1 active:scale-95 transition"
                  >
                    <ChevronLeft className="w-4 h-4 text-emerald-800 shrink-0" />
                    <span className="truncate">{isJp ? '前の項目' : '이전 문항'}</span>
                  </button>
                ) : (
                  <div className="flex-1" />
                )}

                {/* 원문으로 돌아가기 / 만화로 돌아가기 전환 버튼 */}
                <button
                  type="button"
                  onClick={() => setQaModalMode(qaModalMode === 'webtoon' ? 'text' : 'webtoon')}
                  className="py-2.5 px-3 rounded-2xl font-black text-xs bg-emerald-100/90 hover:bg-emerald-200 text-emerald-950 border border-emerald-300 shadow-2xs flex items-center justify-center gap-1.5 active:scale-95 transition shrink-0"
                >
                  {qaModalMode === 'webtoon' ? (
                    <>
                      <span>📜</span>
                      <span>{isJp ? '原文判定へ' : '원문 판정으로'}</span>
                    </>
                  ) : (
                    <>
                      <span>🎨</span>
                      <span>{isJp ? 'マンガ判定へ' : '만화 판정으로'}</span>
                    </>
                  )}
                </button>

                {nextQuestion ? (
                  <button
                    type="button"
                    onClick={() => handleGoToQuestion(nextQuestion)}
                    className="flex-1 py-2.5 px-2 rounded-2xl font-black text-xs bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-800 hover:to-teal-800 text-white shadow-sm flex items-center justify-center gap-1 active:scale-95 transition"
                  >
                    <span className="truncate">{isJp ? '次の項目' : '다음 문항'}</span>
                    <ChevronRight className="w-4 h-4 text-amber-300 shrink-0" />
                  </button>
                ) : (
                  <div className="flex-1" />
                )}
              </div>

              {/* 닫기 (목록으로 돌아가기) */}
              <button
                type="button"
                onClick={closeModal}
                className="w-full py-2.5 rounded-xl font-bold text-xs bg-stone-200 hover:bg-stone-300 text-stone-700 flex items-center justify-center gap-1 active:scale-95 transition"
              >
                <X className="w-3.5 h-3.5 text-stone-500" />
                <span>{isJp ? '閉じる (リストに戻る)' : '닫기 (질문 목록으로 복귀)'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ⚡ Han-Il Rule Comparison Modal */}
      {showComparisonModal && (
        <RuleComparisonModal onClose={() => setShowComparisonModal(false)} isJp={isJp} />
      )}
    </div>
  );
}
