'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Camera, Check, RefreshCw, RotateCw, X, AlertTriangle, ImageIcon } from 'lucide-react';
import { useBackHandler } from '@/lib/backNavigation';

interface ScorecardScanCameraModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (croppedDataUrl: string) => void;
  onFallbackCamera?: () => void;
  existingCount?: number;
}

type CardOrientation = 'PORTRAIT_A6' | 'LANDSCAPE_A6';

/**
 * 어두운 조명·저대비 스코어카드 자동 감마/명암비 보정 (1600px 크롭 후 호출)
 */
export function enhanceDarkScorecardCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
): void {
  try {
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    let sumLuma = 0;
    let sampleCount = 0;
    const hist = new Uint32Array(256);
    const stride = 4 * 8;
    for (let i = 0; i < data.length; i += stride) {
      const luma = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      sumLuma += luma;
      hist[luma] += 1;
      sampleCount += 1;
    }
    const avgLuma = sampleCount > 0 ? sumLuma / sampleCount : 160;
    let p5 = 0;
    let p95 = 255;
    let acc = 0;
    for (let b = 0; b < 256; b += 1) {
      acc += hist[b];
      if (acc >= sampleCount * 0.05) {
        p5 = b;
        break;
      }
    }
    acc = 0;
    for (let b = 255; b >= 0; b -= 1) {
      acc += hist[b];
      if (acc >= sampleCount * 0.05) {
        p95 = b;
        break;
      }
    }
    const spread = Math.max(20, p95 - p5);
    if (avgLuma < 145 || spread < 115) {
      const lut = new Uint8ClampedArray(256);
      const gamma = avgLuma < 95 ? 0.65 : avgLuma < 130 ? 0.78 : 0.92;
      const low = Math.max(0, p5 - 5);
      const high = Math.min(255, p95 + 8);
      const range = Math.max(24, high - low);
      for (let v = 0; v < 256; v += 1) {
        const norm = Math.min(1, Math.max(0, (v - low) / range));
        lut[v] = Math.round(Math.pow(norm, gamma) * 255);
      }
      for (let i = 0; i < data.length; i += 4) {
        data[i] = lut[data[i]];
        data[i + 1] = lut[data[i + 1]];
        data[i + 2] = lut[data[i + 2]];
      }
      ctx.putImageData(imgData, 0, 0);
    }
  } catch {}
}

/**
 * [A4 4등분(A6: 1:1.414) · 3:4 포켓 카드 공용] 네모 가이드 스캔 카메라 모달
 * - 스마트폰 기본 카메라가 16:9여도 네모칸 바깥 빈 여백을 자동 크롭(Auto Crop)하여 1600px 고선명도 확보
 */
export function ScorecardScanCameraModal({
  isOpen,
  onClose,
  onCapture,
  onFallbackCamera,
  existingCount = 0,
}: ScorecardScanCameraModalProps) {
  useBackHandler(isOpen, onClose);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const guideRef = useRef<HTMLDivElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [orientation, setOrientation] = useState<CardOrientation>('PORTRAIT_A6');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [flashActive, setFlashActive] = useState(false);
  const [sessionShots, setSessionShots] = useState(0);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      streamRef.current = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('현재 브라우저에서는 실시간 스캔 카메라를 지원하지 않습니다. 기본 카메라 또는 앨범을 이용해 주세요.');
      return;
    }
    stopStream();
    setIsStarting(true);
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch {
      setCameraError(
        '카메라 권한이 차단되었거나 인앱 브라우저 제한으로 스캔 카메라를 열 수 없습니다. 아래 [기본 카메라 / 앨범] 버튼을 이용해 주세요.'
      );
    } finally {
      setIsStarting(false);
    }
  }, [stopStream]);

  useEffect(() => {
    if (!isOpen) {
      stopStream();
      setSessionShots(0);
      setCameraError(null);
      return;
    }
    void startCamera();
    return () => {
      stopStream();
    };
  }, [isOpen, startCamera, stopStream]);

  const handleCaptureClick = () => {
    const video = videoRef.current;
    const stage = stageRef.current;
    const guide = guideRef.current;
    if (!video || !stage || !guide || !video.videoWidth || !video.videoHeight) return;

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const stageRect = stage.getBoundingClientRect();
    const guideRect = guide.getBoundingClientRect();

    // object-cover 스케일 및 오프셋 역산
    const scale = Math.max(stageRect.width / vw, stageRect.height / vh);
    const renderedW = vw * scale;
    const renderedH = vh * scale;
    const offsetX = (stageRect.width - renderedW) / 2;
    const offsetY = (stageRect.height - renderedH) / 2;

    const relLeft = guideRect.left - stageRect.left - offsetX;
    const relTop = guideRect.top - stageRect.top - offsetY;

    const sx = Math.max(0, Math.round(relLeft / scale));
    const sy = Math.max(0, Math.round(relTop / scale));
    const sw = Math.min(vw - sx, Math.max(100, Math.round(guideRect.width / scale)));
    const sh = Math.min(vh - sy, Math.max(100, Math.round(guideRect.height / scale)));

    const maxDim = 1600;
    let dw = sw;
    let dh = sh;
    if (dw > maxDim || dh > maxDim) {
      if (dw >= dh) {
        dh = Math.round((dh * maxDim) / dw);
        dw = maxDim;
      } else {
        dw = Math.round((dw * maxDim) / dh);
        dh = maxDim;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = dw;
    canvas.height = dh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, dw, dh);
    enhanceDarkScorecardCanvas(ctx, dw, dh);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.84);

    setFlashActive(true);
    setTimeout(() => setFlashActive(false), 160);
    setSessionShots((c) => c + 1);
    onCapture(dataUrl);
  };

  if (!isOpen) return null;

  return (
    <div
      data-testid="scorecard-scan-camera-modal"
      className="fixed inset-0 z-[130] bg-black text-white flex flex-col select-none"
    >
      {/* 상단 헤더 */}
      <div className="px-3 py-2.5 bg-stone-950/90 border-b border-white/10 flex items-center justify-between gap-2 z-20">
        <button
          type="button"
          onClick={onClose}
          className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-black flex items-center gap-1 cursor-pointer"
        >
          <X className="w-4 h-4" />
          <span>닫기</span>
        </button>

        <div className="flex items-center gap-1 bg-stone-900 p-1 rounded-xl border border-white/15">
          <button
            type="button"
            data-testid="btn-scan-orientation-portrait"
            onClick={() => setOrientation('PORTRAIT_A6')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer transition ${
              orientation === 'PORTRAIT_A6'
                ? 'bg-emerald-500 text-stone-950'
                : 'text-stone-300 hover:text-white'
            }`}
          >
            세로 A6 (1:1.41)
          </button>
          <button
            type="button"
            data-testid="btn-scan-orientation-landscape"
            onClick={() => setOrientation('LANDSCAPE_A6')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer transition ${
              orientation === 'LANDSCAPE_A6'
                ? 'bg-emerald-500 text-stone-950'
                : 'text-stone-300 hover:text-white'
            }`}
          >
            가로형 (1.41:1)
          </button>
        </div>

        <span className="px-2.5 py-1 rounded-full bg-emerald-600/30 border border-emerald-400/50 text-emerald-200 text-[11px] font-black">
          {existingCount + sessionShots}장
        </span>
      </div>

      {/* 카메라 프리뷰 + 네모 가이드 영역 */}
      <div ref={stageRef} className="relative flex-1 overflow-hidden flex items-center justify-center bg-stone-950">
        {cameraError ? (
          <div className="max-w-xs mx-auto p-5 rounded-2xl bg-stone-900 border border-amber-400/40 text-center space-y-3 z-20">
            <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto" />
            <p className="text-xs font-bold text-stone-200 leading-relaxed">{cameraError}</p>
            <div className="flex flex-col gap-2">
              {onFallbackCamera && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onFallbackCamera();
                  }}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>기본 카메라 / 앨범으로 촬영</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void startCamera()}
                className="w-full py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>다시 시도</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="absolute inset-0 w-full h-full object-cover"
            />

            {/* 네모 스캔 가이드 박스 (바깥쪽 어둡게 마스킹) */}
            <div
              ref={guideRef}
              style={{
                aspectRatio: orientation === 'PORTRAIT_A6' ? '1 / 1.414' : '1.414 / 1',
                boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.56)',
              }}
              className={`relative z-10 rounded-2xl border-2 border-dashed border-emerald-400/90 transition-all duration-200 flex items-center justify-center ${
                orientation === 'PORTRAIT_A6'
                  ? 'w-[76vw] max-w-[360px] max-h-[68vh]'
                  : 'w-[90vw] max-w-[480px] max-h-[58vh]'
              }`}
            >
              {/* 네 모서리 L자 강조 브래킷 */}
              <span className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-4 border-l-4 border-amber-300 rounded-tl-xl" />
              <span className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-4 border-r-4 border-amber-300 rounded-tr-xl" />
              <span className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-4 border-l-4 border-amber-300 rounded-bl-xl" />
              <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-4 border-r-4 border-amber-300 rounded-br-xl" />

              <div className="px-3 py-1.5 rounded-full bg-black/65 border border-white/20 text-[11px] font-black text-amber-200 text-center pointer-events-none">
                {isStarting
                  ? '카메라 준비 중...'
                  : '종이 스코어카드를 네모 안에 꽉 맞춰주세요'}
              </div>
            </div>

            {flashActive && (
              <div className="absolute inset-0 bg-white/75 z-30 pointer-events-none transition-opacity" />
            )}
          </>
        )}
      </div>

      {/* 하단 셔터 & 완료 바 */}
      <div className="px-4 py-4 bg-stone-950/95 border-t border-white/10 flex items-center justify-between gap-3 z-20">
        <button
          type="button"
          onClick={() =>
            setOrientation((prev) => (prev === 'PORTRAIT_A6' ? 'LANDSCAPE_A6' : 'PORTRAIT_A6'))
          }
          className="px-3 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-black flex items-center gap-1 cursor-pointer"
        >
          <RotateCw className="w-3.5 h-3.5 text-emerald-400" />
          <span>회전</span>
        </button>

        <button
          type="button"
          data-testid="btn-scan-shutter"
          disabled={Boolean(cameraError) || isStarting}
          onClick={handleCaptureClick}
          className="px-6 py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-40 text-stone-950 font-black text-sm shadow-lg flex items-center gap-2 cursor-pointer active:scale-95 transition"
        >
          <Camera className="w-5 h-5" />
          <span>네모 스캔 촬영</span>
        </button>

        <button
          type="button"
          data-testid="btn-scan-done"
          onClick={onClose}
          className="px-3.5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs font-black flex items-center gap-1 cursor-pointer"
        >
          <Check className="w-4 h-4" />
          <span>완료 ({sessionShots})</span>
        </button>
      </div>
    </div>
  );
}
