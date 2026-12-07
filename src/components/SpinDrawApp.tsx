"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FestiveEffects } from "@/components/FestiveEffects";
import {
  playRerollCue,
  playStartCue,
  playTick,
  playWinFanfare,
} from "@/lib/sound";

const TOTAL_NUMBERS = 500;
const STORAGE_KEY = "kgc_natal_2026_spin_v1";
const PRESET_COUNTS = [1, 2, 3, 4, 5, 6];

type SlotStatus = "idle" | "spinning" | "locked" | "reroll";

interface SlotItem {
  id: number;
  value: number | null;
  status: SlotStatus;
}

interface HistoryEntry {
  number: number;
  status: "won" | "skipped";
  timestamp: string;
}

interface PersistedState {
  history: HistoryEntry[];
  drawCount: number;
  muted: boolean;
}

function formatNumber(value: number | null): string {
  if (value === null) return "---";
  return String(value).padStart(3, "0");
}

function sampleUniqueNumbers(pool: number[], count: number): number[] {
  const copy = [...pool];
  const result: number[] = [];
  for (let i = 0; i < count && copy.length > 0; i++) {
    const idx = Math.floor(Math.random() * copy.length);
    result.push(copy[idx]);
    copy[idx] = copy[copy.length - 1];
    copy.pop();
  }
  return result;
}

function createInitialSlots(count: number): SlotItem[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i,
    value: null,
    status: "idle",
  }));
}

export function SpinDrawApp() {
  const [drawCount, setDrawCount] = useState<number>(4);
  const [countInput, setCountInput] = useState<string>("4");
  const [slots, setSlots] = useState<SlotItem[]>(() => createInitialSlots(4));
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [muted, setMuted] = useState<boolean>(false);
  const [hydrated, setHydrated] = useState<boolean>(false);

  const [showOperatorBar, setShowOperatorBar] = useState<boolean>(true);
  const [showHistoryModal, setShowHistoryModal] = useState<boolean>(false);
  const [showResetConfirm, setShowResetConfirm] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [confettiTrigger, setConfettiTrigger] = useState<number>(0);
  const [notice, setNotice] = useState<string | null>(null);

  const spinIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tickCounterRef = useRef<number>(0);

  // Hydrate persisted state from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedState>;
        if (Array.isArray(parsed.history)) {
          setHistory(parsed.history);
        }
        if (typeof parsed.drawCount === "number" && parsed.drawCount >= 1 && parsed.drawCount <= 20) {
          setDrawCount(parsed.drawCount);
          setCountInput(String(parsed.drawCount));
          setSlots(createInitialSlots(parsed.drawCount));
        }
        if (typeof parsed.muted === "boolean") {
          setMuted(parsed.muted);
        }
      }
    } catch {
      // Ignore corrupted localStorage
    }
    setHydrated(true);
  }, []);

  // Save persisted state
  useEffect(() => {
    if (!hydrated) return;
    try {
      const payload: PersistedState = { history, drawCount, muted };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [history, drawCount, muted, hydrated]);

  // Track fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Clear notice after 3.5 seconds
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  // Cleanup interval on unmount
  useEffect(() => {
    return () => {
      if (spinIntervalRef.current) clearInterval(spinIntervalRef.current);
    };
  }, []);

  const usedNumbersSet = useMemo(() => {
    return new Set(history.map((h) => h.number));
  }, [history]);

  const availablePool = useMemo(() => {
    const pool: number[] = [];
    for (let n = 1; n <= TOTAL_NUMBERS; n++) {
      if (!usedNumbersSet.has(n)) {
        pool.push(n);
      }
    }
    return pool;
  }, [usedNumbersSet]);

  const isSpinning = slots.some((s) => s.status === "spinning");
  const hasRerollPending = slots.some((s) => s.status === "reroll");

  const applyDrawCount = useCallback(
    (nextCount: number) => {
      if (isSpinning) return;
      const clamped = Math.max(1, Math.min(20, Math.floor(nextCount)));
      setDrawCount(clamped);
      setCountInput(String(clamped));
      setSlots(createInitialSlots(clamped));
    },
    [isSpinning]
  );

  const handleCountInputChange = (val: string) => {
    setCountInput(val);
    const parsed = parseInt(val, 10);
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 20) {
      if (!isSpinning) {
        setDrawCount(parsed);
        setSlots(createInitialSlots(parsed));
      }
    }
  };

  const handleStart = useCallback(() => {
    if (isSpinning) return;

    const targetIndices = hasRerollPending
      ? slots
          .map((s, idx) => (s.status === "reroll" ? idx : -1))
          .filter((idx) => idx !== -1)
      : slots.map((_, idx) => idx);

    if (targetIndices.length === 0) return;

    if (availablePool.length < targetIndices.length) {
      setNotice(
        `Sisa nomor (${availablePool.length}) tidak cukup untuk ${targetIndices.length} undian.`
      );
      return;
    }

    playStartCue(muted);

    setSlots((prev) =>
      prev.map((slot, idx) =>
        targetIndices.includes(idx)
          ? {
              ...slot,
              status: "spinning",
              value:
                slot.value ??
                availablePool[Math.floor(Math.random() * availablePool.length)],
            }
          : slot
      )
    );

    if (spinIntervalRef.current) clearInterval(spinIntervalRef.current);

    spinIntervalRef.current = setInterval(() => {
      const previewNumbers = sampleUniqueNumbers(availablePool, targetIndices.length);
      tickCounterRef.current += 1;
      playTick(muted, tickCounterRef.current % 4);

      setSlots((prev) =>
        prev.map((slot) => {
          if (slot.status !== "spinning") return slot;
          const pos = targetIndices.indexOf(slot.id);
          return {
            ...slot,
            value: previewNumbers[pos] ?? availablePool[0],
          };
        })
      );
    }, 55);
  }, [isSpinning, hasRerollPending, slots, availablePool, muted]);

  const handleStop = useCallback(() => {
    if (!isSpinning) return;

    if (spinIntervalRef.current) {
      clearInterval(spinIntervalRef.current);
      spinIntervalRef.current = null;
    }

    const spinningIndices = slots
      .map((s, idx) => (s.status === "spinning" ? idx : -1))
      .filter((idx) => idx !== -1);

    const winners = sampleUniqueNumbers(availablePool, spinningIndices.length);
    const nowIso = new Date().toISOString();

    setSlots((prev) =>
      prev.map((slot) => {
        if (slot.status !== "spinning") return slot;
        const pos = spinningIndices.indexOf(slot.id);
        return {
          ...slot,
          value: winners[pos] ?? slot.value,
          status: "locked",
        };
      })
    );

    setHistory((prev) => [
      ...winners.map((num) => ({
        number: num,
        status: "won" as const,
        timestamp: nowIso,
      })),
      ...prev,
    ]);

    playWinFanfare(muted);
    setConfettiTrigger((c) => c + 1);
  }, [isSpinning, slots, availablePool, muted]);

  const handleRerollSlot = useCallback(
    (slotId: number) => {
      if (isSpinning) return;
      const target = slots.find((s) => s.id === slotId);
      if (!target || target.status !== "locked" || target.value === null) return;

      const oldNumber = target.value;
      playRerollCue(muted);

      // Mark the unclaimed number as "skipped" in history so it remains excluded from the pool
      setHistory((prev) =>
        prev.map((entry) =>
          entry.number === oldNumber && entry.status === "won"
            ? { ...entry, status: "skipped" }
            : entry
        )
      );

      // Unlock ONLY this slot for reroll; keep all other locked slots untouched
      setSlots((prev) =>
        prev.map((s) =>
          s.id === slotId ? { ...s, value: null, status: "reroll" } : s
        )
      );

      setNotice(
        `Nomor ${formatNumber(oldNumber)} ditandai hangus. Tekan START untuk mengundi ulang slot tersebut.`
      );
    },
    [isSpinning, slots, muted]
  );

  const handleResetPool = () => {
    if (isSpinning) return;
    setHistory([]);
    setSlots(createInitialSlots(drawCount));
    setShowResetConfirm(false);
    setNotice("Seluruh pool nomor 001–500 telah di-reset.");
  };

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  // Keyboard shortcuts for operator convenience
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;

      if (e.code === "Space") {
        e.preventDefault();
        if (isSpinning) {
          handleStop();
        } else {
          handleStart();
        }
      } else if (e.key === "m" || e.key === "M") {
        setMuted((prev) => !prev);
      } else if (e.key === "f" || e.key === "F") {
        toggleFullscreen();
      } else if (e.key === "h" || e.key === "H") {
        setShowOperatorBar((prev) => !prev);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSpinning, handleStart, handleStop, toggleFullscreen]);

  // Responsive grid columns & sizing based on slot count
  const gridLayoutClass = useMemo(() => {
    if (drawCount === 1) return "grid-cols-1 max-w-md";
    if (drawCount === 2) return "grid-cols-1 sm:grid-cols-2 max-w-3xl";
    if (drawCount === 3) return "grid-cols-1 sm:grid-cols-3 max-w-5xl";
    if (drawCount === 4) return "grid-cols-2 max-w-3xl";
    if (drawCount <= 6) return "grid-cols-2 sm:grid-cols-3 max-w-5xl";
    if (drawCount <= 8) return "grid-cols-2 sm:grid-cols-4 max-w-6xl";
    return "grid-cols-3 sm:grid-cols-4 md:grid-cols-5 max-w-6xl";
  }, [drawCount]);

  const cardSizeClass = useMemo(() => {
    if (drawCount <= 2) return "h-20 sm:h-24 text-4xl sm:text-5xl";
    if (drawCount <= 4) return "h-16 sm:h-20 text-3xl sm:text-4xl";
    if (drawCount <= 6) return "h-14 sm:h-[72px] text-2xl sm:text-4xl";
    return "h-12 sm:h-14 text-xl sm:text-2xl";
  }, [drawCount]);

  const wonCount = history.filter((h) => h.status === "won").length;
  const skippedCount = history.filter((h) => h.status === "skipped").length;

  return (
    <main className="relative h-screen w-screen overflow-hidden select-none bg-[#233d1f]">
      {/* Background Image */}
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/Story Natal KGC 2026.png')" }}
        aria-hidden="true"
      />

      {/* Festive Snowfall + Confetti Canvas */}
      <FestiveEffects confettiTrigger={confettiTrigger} />

      {/* Main Stage Content: strict top safe-zone so logo & "The Light is Here" are never covered */}
      <div className="relative z-10 flex h-full w-full flex-col items-center px-4 sm:px-8">
        {/* Reserved Top Safe-Zone for Ornaments, KGC Logo & "The Light is Here" */}
        <div className="h-[41vh] w-full shrink-0 sm:h-[43vh]" aria-hidden="true" />

        {/* Lower Interactive Stage */}
        <div className="flex w-full flex-1 flex-col items-center justify-center pb-14">
          {/* Notice Banner */}
          {notice && (
            <div className="mb-3 rounded-full bg-black/65 px-5 py-1.5 text-center text-xs font-medium text-amber-200 shadow-lg backdrop-blur-md sm:text-sm">
              {notice}
            </div>
          )}

          {/* Number Slots Grid */}
          <div
            className={`grid w-full gap-3 sm:gap-5 ${gridLayoutClass}`}
          >
          {slots.map((slot) => {
            const isSlotSpinning = slot.status === "spinning";
            const isSlotLocked = slot.status === "locked";
            const isSlotReroll = slot.status === "reroll";

            return (
              <div
                key={slot.id}
                className={`group relative flex items-center justify-center rounded-full bg-white/95 px-6 shadow-[0_10px_30px_rgba(0,0,0,0.28)] transition-all duration-200 ${cardSizeClass} ${
                  isSlotSpinning
                    ? "scale-[1.03] ring-4 ring-amber-300/90 shadow-[0_0_28px_rgba(253,224,71,0.55)]"
                    : isSlotLocked
                    ? "ring-2 ring-amber-400/80 shadow-[0_0_22px_rgba(250,204,21,0.35)]"
                    : isSlotReroll
                    ? "ring-4 ring-dashed ring-amber-400 bg-amber-50/95"
                    : "hover:shadow-[0_12px_32px_rgba(0,0,0,0.34)]"
                }`}
              >
                {/* Slot Number */}
                <span
                  className={`font-extrabold tracking-widest tabular-nums transition-transform duration-150 ${
                    isSlotSpinning
                      ? "text-[#1e4620] blur-[0.4px]"
                      : isSlotLocked
                      ? "text-[#163a18] scale-105"
                      : isSlotReroll
                      ? "text-amber-600"
                      : "text-neutral-400"
                  }`}
                >
                  {formatNumber(slot.value)}
                </span>

                {/* Reroll Badge */}
                {isSlotReroll && (
                  <span className="absolute -top-2.5 rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white shadow">
                    Siap Diulang
                  </span>
                )}

                {/* Per-Slot Reroll Button (shown when locked & not spinning) */}
                {isSlotLocked && !isSpinning && (
                  <button
                    type="button"
                    onClick={() => handleRerollSlot(slot.id)}
                    title="Peserta tidak hadir? Ulangi nomor di slot ini saja"
                    className="absolute right-3 flex h-8 w-8 items-center justify-center rounded-full bg-neutral-100 text-neutral-600 opacity-75 shadow-sm transition-all hover:scale-110 hover:bg-amber-100 hover:text-amber-800 hover:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="h-4 w-4"
                    >
                      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                      <path d="M3 3v5h5" />
                    </svg>
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* START & STOP Action Buttons (matching Image 2) */}
        <div className="mt-5 grid w-full max-w-3xl grid-cols-2 gap-4 sm:mt-7 sm:gap-6">
          <button
            type="button"
            onClick={handleStart}
            disabled={isSpinning || availablePool.length === 0}
            className="flex h-13 items-center justify-center rounded-full bg-white/95 text-base font-extrabold tracking-widest text-[#1e4620] shadow-[0_8px_24px_rgba(0,0,0,0.28)] transition-all hover:scale-[1.02] hover:bg-white active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-white/60 disabled:text-[#1e4620]/45 sm:h-15 sm:text-xl"
          >
            {hasRerollPending ? "START ULANG" : "START"}
          </button>

          <button
            type="button"
            onClick={handleStop}
            disabled={!isSpinning}
            className="flex h-13 items-center justify-center rounded-full bg-white/95 text-base font-extrabold tracking-widest text-[#991b1b] shadow-[0_8px_24px_rgba(0,0,0,0.28)] transition-all hover:scale-[1.02] hover:bg-white active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-white/60 disabled:text-[#991b1b]/45 sm:h-15 sm:text-xl"
          >
            STOP
          </button>
        </div>
        </div>
      </div>

      {/* Floating Toggle Button to Hide/Show Operator Bar */}
      <button
        type="button"
        onClick={() => setShowOperatorBar((v) => !v)}
        title="Tampilkan / Sembunyikan Panel Operator (Shortcut: H)"
        className="fixed bottom-3 right-3 z-30 flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white/85 backdrop-blur-md transition hover:bg-black/75 hover:text-white"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-4 w-4"
        >
          <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      </button>

      {/* Compact Operator Control Bar */}
      {showOperatorBar && (
        <div className="fixed bottom-3 left-1/2 z-30 flex max-w-[92vw] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white shadow-2xl backdrop-blur-md sm:rounded-full sm:px-4">
          {/* Quick Presets */}
          <div className="flex items-center gap-1">
            <span className="mr-1 font-medium text-white/75">Undian:</span>
            {PRESET_COUNTS.map((num) => (
              <button
                key={num}
                type="button"
                disabled={isSpinning}
                onClick={() => applyDrawCount(num)}
                className={`h-7 w-7 rounded-full font-bold transition ${
                  drawCount === num
                    ? "bg-amber-400 text-neutral-900 shadow"
                    : "bg-white/10 text-white hover:bg-white/25"
                } disabled:opacity-40`}
              >
                {num}
              </button>
            ))}
            <input
              type="number"
              min={1}
              max={20}
              disabled={isSpinning}
              value={countInput}
              onChange={(e) => handleCountInputChange(e.target.value)}
              aria-label="Jumlah undian"
              className="ml-1 h-7 w-12 rounded-full border border-white/20 bg-white/10 px-2 text-center font-bold text-white outline-none focus:border-amber-400 disabled:opacity-40"
            />
          </div>

          <div className="hidden h-4 w-px bg-white/20 sm:block" />

          {/* Remaining Pool */}
          <span className="rounded-full bg-emerald-950/80 px-2.5 py-1 font-semibold text-emerald-300 tabular-nums">
            Sisa: {availablePool.length} / {TOTAL_NUMBERS}
          </span>

          {/* Sound Toggle */}
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            title="Suara (M)"
            className={`rounded-full px-2.5 py-1 font-medium transition ${
              muted
                ? "bg-red-500/25 text-red-200 hover:bg-red-500/40"
                : "bg-white/10 text-white hover:bg-white/20"
            }`}
          >
            {muted ? "🔇 Mute" : "🔊 Suara"}
          </button>

          {/* Fullscreen Toggle */}
          <button
            type="button"
            onClick={toggleFullscreen}
            title="Layar Penuh (F)"
            className="rounded-full bg-white/10 px-2.5 py-1 font-medium text-white transition hover:bg-white/20"
          >
            {isFullscreen ? "Keluar FS" : "⛶ Fullscreen"}
          </button>

          {/* History Button */}
          <button
            type="button"
            onClick={() => setShowHistoryModal(true)}
            className="rounded-full bg-white/10 px-2.5 py-1 font-medium text-white transition hover:bg-white/20"
          >
            Riwayat ({wonCount})
          </button>

          {/* Reset Pool */}
          <button
            type="button"
            disabled={isSpinning || history.length === 0}
            onClick={() => setShowResetConfirm(true)}
            className="rounded-full bg-red-600/75 px-2.5 py-1 font-semibold text-white transition hover:bg-red-600 disabled:opacity-40"
          >
            Reset
          </button>
        </div>
      )}

      {/* History Modal */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-2xl border border-white/15 bg-neutral-900 p-5 text-white shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-amber-300">
                  Riwayat Nomor Undian
                </h2>
                <p className="text-xs text-neutral-400">
                  Menang: {wonCount} • Hangus/Diulang: {skippedCount} • Sisa Pool:{" "}
                  {availablePool.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold hover:bg-white/20"
              >
                Tutup
              </button>
            </div>

            {history.length === 0 ? (
              <p className="py-10 text-center text-sm text-neutral-400">
                Belum ada nomor yang diundi.
              </p>
            ) : (
              <div className="grid grid-cols-4 gap-2 overflow-y-auto pr-1 sm:grid-cols-5">
                {history.map((item, idx) => (
                  <div
                    key={`${item.number}-${idx}`}
                    className={`flex flex-col items-center justify-center rounded-xl border px-2 py-2 tabular-nums ${
                      item.status === "won"
                        ? "border-emerald-500/40 bg-emerald-950/60 text-emerald-200"
                        : "border-amber-500/30 bg-amber-950/40 text-amber-300/70 line-through"
                    }`}
                  >
                    <span className="text-base font-bold">
                      {formatNumber(item.number)}
                    </span>
                    <span className="text-[10px] uppercase">
                      {item.status === "won" ? "Menang" : "Hangus"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Reset Confirmation Modal */}
      {showResetConfirm && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-neutral-900 p-5 text-white shadow-2xl">
            <h2 className="text-lg font-bold text-red-400">Reset Pool Undian?</h2>
            <p className="mt-2 text-sm text-neutral-300">
              Semua riwayat nomor yang sudah keluar ({history.length} nomor) akan
              dihapus dan seluruh angka <strong>001–500</strong> akan tersedia
              kembali.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                className="rounded-full bg-white/10 px-4 py-2 text-xs font-semibold hover:bg-white/20"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleResetPool}
                className="rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500"
              >
                Ya, Reset Semua
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
