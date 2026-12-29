import React from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  CalendarCheck,
  ClipboardList,
  Database,
  LineChart,
  Monitor,
  Moon,
  ShieldCheck,
  Stethoscope,
  Sun,
} from 'lucide-react';
import { auth, signInWithGoogle } from './lib/firebase';
import { ensureUserProfile } from './lib/dentalService';
import type { UserProfile } from './types/dental';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StaffWorkstation } from './components/StaffWorkstation';
import { TvQueueBoard } from './components/TvQueueBoard';
import { PatientPortal } from './components/PatientPortal';

type AppView = 'auto' | 'staff' | 'tv' | 'patient';

function getInitialViewFromUrl(): AppView {
  try {
    const params = new URLSearchParams(window.location.search);
    const v = params.get('view');
    if (v === 'tv' || v === 'patient' || v === 'staff') return v;
  } catch {
    // ignore URL parse issues
  }
  return 'auto';
}

function AppContent() {
  const [authReady, setAuthReady] = React.useState(false);
  const [firebaseUser, setFirebaseUser] = React.useState<User | null>(null);
  const [userProfile, setUserProfile] = React.useState<UserProfile | null>(null);
  const [view, setView] = React.useState<AppView>(getInitialViewFromUrl);
  const [authError, setAuthError] = React.useState<string>('');
  const [signingIn, setSigningIn] = React.useState(false);
  const [theme, setTheme] = React.useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('donphut_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  React.useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('donphut_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = React.useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const syncProfile = React.useCallback(async (user: User) => {
    const profile = await ensureUserProfile(
      user.uid,
      user.email || '',
      user.displayName || user.email || 'ผู้ใช้งาน'
    );
    setUserProfile(profile);
  }, []);

  React.useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          await syncProfile(user);
        } catch (err) {
          setAuthError(err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลสิทธิ์ผู้ใช้ได้');
        }
      } else {
        setUserProfile(null);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [syncProfile]);

  const handleSignIn = async (preferredView?: AppView) => {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithGoogle();
      if (preferredView) setView(preferredView);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'ไม่สามารถเข้าสู่ระบบด้วย Google ได้ กรุณาลองใหม่'
      );
    } finally {
      setSigningIn(false);
    }
  };

  if (view === 'tv') {
    return (
      <TvQueueBoard
        onBack={() => {
          setView('auto');
        }}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-teal-700 dark:border-teal-400 border-t-transparent rounded-full animate-spin mx-auto" />
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
            กำลังเชื่อมต่อระบบแผนกทันตกรรม รพ.ดอนพุด...
          </div>
        </div>
      </div>
    );
  }

  if (view === 'patient') {
    return (
      <PatientPortal
        userProfile={userProfile}
        onProfileUpdated={async () => {
          if (firebaseUser) await syncProfile(firebaseUser);
        }}
        onSwitchView={(next) => setView(next)}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  if (firebaseUser && userProfile) {
    const isStaff =
      userProfile.role === 'admin' ||
      userProfile.role === 'dentist' ||
      userProfile.role === 'staff';

    if (view === 'staff' && !isStaff) {
      return (
        <PatientPortal
          userProfile={userProfile}
          onProfileUpdated={async () => {
            await syncProfile(firebaseUser);
          }}
          onSwitchView={(next) => setView(next)}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      );
    }

    if (isStaff && (view === 'auto' || view === 'staff')) {
      return (
        <StaffWorkstation
          userProfile={userProfile}
          onSwitchView={(next) => setView(next)}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      );
    }

    return (
      <PatientPortal
        userProfile={userProfile}
        onProfileUpdated={async () => {
          await syncProfile(firebaseUser);
        }}
        onSwitchView={(next) => setView(next)}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  // Unauthenticated Landing & Portal Entry
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar Contract: 3 zones */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            Don Phut DentalCare
          </span>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <button
              type="button"
              onClick={() => setView('patient')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              นัดหมายออนไลน์
            </button>
            <button
              type="button"
              onClick={() => setView('tv')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              หน้าจอทีวีคิว
            </button>
            <a
              href="#capabilities"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              ความสามารถระบบ
            </a>
            <a
              href="#hosxp-line"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              HOSxP &amp; LINE OA
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              disabled={signingIn}
              onClick={() => handleSignIn('auto')}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              {signingIn ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วย Google'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-12 space-y-12">
        {authError && (
          <div className="bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 px-4 py-3 rounded-xl text-xs font-medium">
            {authError}
          </div>
        )}

        {/* Hero Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 lg:p-10 flex flex-col justify-between">
            <div>
              <div className="text-xs font-medium text-teal-700 dark:text-teal-400">
                โรงพยาบาลดอนพุด · แผนกทันตกรรม
              </div>
              <h1 className="mt-3 text-3xl lg:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-tight text-balance">
                ระบบบริหารงานทันตกรรม เชื่อมต่อ HOSxP นัดหมายออนไลน์ และคิวเรียลไทม์
              </h1>
              <p className="mt-4 text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                ยกระดับการให้บริการแผนกทันตกรรม โรงพยาบาลดอนพุด ตั้งแต่การจองคิวออนไลน์ของผู้ป่วย การแจ้งเตือนผ่าน LINE OA Flex Message หน้าจอเรียกคิวห้องรอตรวจ ไปจนถึงการบันทึกผังฟัน 32 ซี่และสรุปสถิติรายวันแบบเรียลไทม์
              </p>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={signingIn}
                onClick={() => handleSignIn('auto')}
                className="px-5 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
              >
                เข้าสู่ระบบเจ้าหน้าที่ / ผู้ป่วย
              </button>
              <button
                type="button"
                onClick={() => setView('tv')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                <Monitor className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                เปิดหน้าจอทีวีห้องรอตรวจ
              </button>
              <button
                type="button"
                onClick={() => setView('patient')}
                className="px-4 py-2.5 text-sm font-medium text-teal-800 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0"
              >
                ดูพอร์ทัลผู้ป่วย
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="w-4 h-4 text-amber-400" />
                    <span>โหมดสว่าง</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-4 h-4 text-slate-600" />
                    <span>โหมดมืด</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 bg-slate-900 dark:bg-slate-900 border border-transparent dark:border-slate-800 text-white rounded-2xl p-8 flex flex-col justify-between">
            <div>
              <div className="text-xs font-medium text-teal-300">
                มาตรฐานการเชื่อมต่อและความปลอดภัย
              </div>
              <h2 className="text-xl font-semibold mt-2">
                พร้อมใช้งานร่วมกับฐานข้อมูล HOSxP และ LINE Official Account
              </h2>
              <div className="mt-6 space-y-4 text-xs text-slate-300">
                <div className="flex items-start gap-3">
                  <Database className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-white">โครงสร้างข้อมูล HOSxP</div>
                    <div className="mt-0.5">
                      รองรับฟิลด์ patient, ovst, dtmain, oapp พร้อมนำเข้า/ส่งออกไฟล์ CSV สำหรับ Excel และเชื่อมต่อ API Gateway
                    </div>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-white">แยกสิทธิ์เจ้าหน้าที่และผู้ป่วย (RBAC)</div>
                    <div className="mt-0.5">
                      ผู้ป่วยเข้าถึงได้เฉพาะนัดหมายและประวัติของตนเอง ส่วนหน้าจอ TV แสดงเฉพาะเลขคิวและชื่อย่อเพื่อปกป้องข้อมูลส่วนบุคคล
                    </div>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Stethoscope className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-white">แผนผังฟัน 32 ซี่ &amp; ICD-10-TM</div>
                    <div className="mt-0.5">
                      บันทึกหัตถการรายซี่ฟัน พร้อมแจ้งเตือนประวัติแพ้ยาและสรุปยอดตามสิทธิ์บัตรทอง ประกันสังคม และข้าราชการ
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4-Column Feature Strip */}
        <section id="capabilities" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <CalendarCheck className="w-5 h-5 text-teal-700 dark:text-teal-400 mb-3" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">01. นัดหมายออนไลน์ &amp; LINE OA</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
              ผู้ป่วยจองนัดหมายเลือกวันเวลาและบริการได้เอง พร้อมรับการ์ดยืนยันและแจ้งเตือนใกล้ถึงคิวผ่าน LINE Flex Message
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <ClipboardList className="w-5 h-5 text-teal-700 dark:text-teal-400 mb-3" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">02. ระบบคิว &amp; หน้าจอทีวีเสียงไทย</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
              ออกบัตรคิว Walk-in หรือเช็กอินจากนัดหมาย เรียกคิวเข้าห้องตรวจแบบเรียลไทม์พร้อมเสียงประกาศภาษาไทยอัตโนมัติ
            </p>
          </div>
          <div id="hosxp-line" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <Database className="w-5 h-5 text-teal-700 dark:text-teal-400 mb-3" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">03. ประวัติการรักษา HOSxP</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
              เชื่อมโยงข้อมูลประวัติทันตกรรม ผังฟัน 32 ซี่ และคำเตือนแพ้ยา นำเข้าไฟล์ CSV จาก HOSxP หรือเชื่อมต่อ API Gateway
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <LineChart className="w-5 h-5 text-teal-700 dark:text-teal-400 mb-3" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">04. รายงานสรุปผลรายวัน</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
              สถิติผู้รับบริการแบบเรียลไทม์แยกตามหัตถการ สิทธิ์การรักษา ภาระงานทันตแพทย์ พร้อมพิมพ์ A4 และส่งออก Excel CSV
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
