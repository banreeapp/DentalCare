import React from 'react';
import { ArrowLeft, Volume2, VolumeX } from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { todayIsoDate } from '../lib/dentalService';
import { DENTAL_ROOMS, type PublicQueueBoardItem } from '../types/dental';

interface TvQueueBoardProps {
  onBack: () => void;
}

function playSoftChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.5);
    });
  } catch {
    // ignore audio restriction errors
  }
}

export const TvQueueBoard: React.FC<TvQueueBoardProps> = ({ onBack }) => {
  const [items, setItems] = React.useState<PublicQueueBoardItem[]>([]);
  const [clock, setClock] = React.useState(() => new Date());
  const [audioEnabled, setAudioEnabled] = React.useState(false);
  const announcedRef = React.useRef<Set<string>>(new Set());
  const todayDate = React.useMemo(() => todayIsoDate(), []);

  React.useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  React.useEffect(() => {
    const q = query(
      collection(db, 'queue_public_board'),
      where('queueDate', '==', todayDate),
      limit(60)
    );
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as PublicQueueBoardItem),
        }));
        list.sort((a, b) => a.queueNumber.localeCompare(b.queueNumber));
        setItems(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'queue_public_board');
      }
    );
    return unsubscribe;
  }, [todayDate]);

  const callingItems = React.useMemo(
    () => items.filter((i) => i.status === 'calling'),
    [items]
  );

  const inTreatmentItems = React.useMemo(
    () => items.filter((i) => i.status === 'in_treatment'),
    [items]
  );

  const waitingItems = React.useMemo(
    () => items.filter((i) => i.status === 'waiting'),
    [items]
  );

  // Thai voice announcement when new queue enters "calling" state
  React.useEffect(() => {
    if (!audioEnabled) return;
    for (const item of callingItems) {
      const key = `${item.id}_${item.roomNumber}`;
      if (!announcedRef.current.has(key)) {
        announcedRef.current.add(key);
        playSoftChime();
        if ('speechSynthesis' in window) {
          const utter = new SpeechSynthesisUtterance(
            `ขอเชิญหมายเลขคิว ${item.queueNumber.split('').join(' ')} ${item.displayName} เข้า${item.roomNumber} ค่ะ`
          );
          utter.lang = 'th-TH';
          utter.rate = 0.92;
          window.speechSynthesis.speak(utter);
        }
      }
    }
  }, [callingItems, audioEnabled]);

  const toggleAudio = () => {
    const next = !audioEnabled;
    setAudioEnabled(next);
    if (next) {
      playSoftChime();
    } else if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-50 flex flex-col">
      {/* Top Bar */}
      <header className="bg-slate-900 border-b border-slate-800 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            กลับหน้าหลัก
          </button>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">
              แผนกทันตกรรม โรงพยาบาลดอนพุด
            </h1>
            <p className="text-xs text-slate-400">
              หน้าจอแสดงลำดับคิวบริการแบบเรียลไทม์ (ห้องรอตรวจ)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={toggleAudio}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border transition-colors ${
              audioEnabled
                ? 'bg-teal-600 border-teal-500 text-white'
                : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {audioEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            {audioEnabled ? 'เปิดเสียงประกาศภาษาไทยอยู่' : 'เปิดเสียงเรียกคิว (TV)'}
          </button>

          <div className="text-right">
            <div className="font-mono text-2xl font-bold text-teal-400 tabular-nums leading-none">
              {clock.toLocaleTimeString('th-TH', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </div>
            <div className="text-xs text-slate-400 mt-1">
              {clock.toLocaleDateString('th-TH', {
                weekday: 'long',
                year: 'numeric',
                month: 'short',
                day: 'numeric',
              })}
            </div>
          </div>
        </div>
      </header>

      {/* Main Split Grid */}
      <main className="flex-1 p-6 grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-6 max-w-[1440px] w-full mx-auto">
        {/* Left: Calling & Rooms */}
        <section className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
            <div className="text-sm font-semibold text-teal-400 mb-4">
              กำลังเรียกเข้าห้องตรวจขณะนี้
            </div>

            {callingItems.length === 0 ? (
              <div className="py-14 text-center border border-dashed border-slate-800 rounded-xl">
                <div className="text-lg font-medium text-slate-400">
                  กรุณารอสักครู่ กำลังเตรียมเรียกคิวถัดไป
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  ผู้ป่วยสามารถสแกน LINE OA @donphutdental เพื่อรับแจ้งเตือนเมื่อใกล้ถึงคิว
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {callingItems.map((c) => (
                  <div
                    key={c.id}
                    className="bg-teal-950/70 border border-teal-600/60 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div>
                      <div className="text-xs font-medium text-teal-300">
                        {c.roomNumber} · {c.dentistName || 'ทันตแพทย์ประจำห้อง'}
                      </div>
                      <div className="text-2xl font-semibold text-white mt-1">
                        {c.displayName}
                      </div>
                      <div className="text-sm text-teal-200 mt-1">{c.serviceType}</div>
                    </div>
                    <div className="bg-teal-600 text-white px-7 py-4 rounded-xl font-mono text-5xl font-bold tabular-nums tracking-tight">
                      {c.queueNumber}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Room Status Matrix */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {DENTAL_ROOMS.map((room) => {
              const active =
                callingItems.find((i) => i.roomNumber === room) ||
                inTreatmentItems.find((i) => i.roomNumber === room);
              return (
                <div
                  key={room}
                  className="bg-slate-900 border border-slate-800 rounded-xl p-5"
                >
                  <div className="text-xs font-medium text-slate-400">{room}</div>
                  {active ? (
                    <div className="mt-2">
                      <div className="font-mono text-3xl font-bold text-white tabular-nums">
                        {active.queueNumber}
                      </div>
                      <div className="text-xs text-teal-400 mt-1 truncate">
                        {active.status === 'calling' ? 'กำลังเรียก' : 'กำลังตรวจ'} ·{' '}
                        {active.displayName}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 text-sm text-slate-500">ว่าง / พร้อมให้บริการ</div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Waiting Queue List */}
        <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-col">
          <div className="flex items-center justify-between pb-4 border-b border-slate-800">
            <h2 className="text-base font-semibold text-white">คิวที่กำลังรอตรวจ</h2>
            <span className="font-mono text-sm font-semibold text-amber-400 tabular-nums">
              {waitingItems.length} คิว
            </span>
          </div>

          <div className="mt-4 flex-1 space-y-2.5 overflow-y-auto">
            {waitingItems.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                ไม่มีคิวรอตรวจในขณะนี้
              </div>
            ) : (
              waitingItems.map((w, index) => (
                <div
                  key={w.id}
                  className="bg-slate-800/70 border border-slate-800 rounded-xl px-4 py-3.5 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <span className="font-mono text-2xl font-bold text-amber-300 tabular-nums w-20 shrink-0">
                      {w.queueNumber}
                    </span>
                    <div className="min-w-0">
                      <div className="text-base font-medium text-white truncate">
                        {w.displayName}
                      </div>
                      <div className="text-xs text-slate-400 truncate">
                        {w.serviceType} · {w.roomNumber}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-medium text-slate-300">
                      {index === 0 ? 'คิวถัดไป' : `รออีก ${index + 1} คิว`}
                    </div>
                    {w.priority === 'urgent' && (
                      <div className="text-[11px] text-rose-400 font-medium">เร่งด่วน</div>
                    )}
                    {w.priority === 'elderly' && (
                      <div className="text-[11px] text-amber-400">ผู้สูงอายุ</div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
