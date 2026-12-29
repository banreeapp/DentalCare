import React from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  Clock,
  FileText,
  LogOut,
  MessageSquare,
  Monitor,
  Moon,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Sun,
  UserCheck,
} from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, signInWithGoogle, signOutAccount } from '../lib/firebase';
import {
  createAppointment,
  fetchAppointments,
  fetchMyCheckinScreenings,
  fetchPatients,
  fetchTreatments,
  savePatientRecord,
  todayIsoDate,
  updateAppointmentStatus,
  updateOwnUserLink,
} from '../lib/dentalService';
import {
  DENTAL_PROCEDURE_CATALOG,
  PTTYPE_LABELS,
  TIME_SLOTS,
  type Appointment,
  type CheckinScreening,
  type EligibilityVerificationResult,
  type PatientRecord,
  type PtTypeCode,
  type PublicQueueBoardItem,
  type TreatmentRecord,
  type UserProfile,
} from '../types/dental';
import { LineFlexPreview } from './LineFlexPreview';
import {
  PatientBookingModal,
  type PatientBookingValues,
} from './PatientBookingModal';
import { PatientEligibilityModal } from './PatientEligibilityModal';
import { PatientSelfCheckinModal } from './PatientSelfCheckinModal';

interface PatientPortalProps {
  userProfile: UserProfile | null;
  onProfileUpdated: () => Promise<void>;
  onSwitchView: (view: 'staff' | 'tv' | 'patient') => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export const PatientPortal: React.FC<PatientPortalProps> = ({
  userProfile,
  onProfileUpdated,
  onSwitchView,
  theme,
  onToggleTheme,
}) => {
  const [todayDate] = React.useState(() => todayIsoDate());
  const [publicQueues, setPublicQueues] = React.useState<PublicQueueBoardItem[]>([]);
  const [myAppointments, setMyAppointments] = React.useState<Appointment[]>([]);
  const [myTreatments, setMyTreatments] = React.useState<TreatmentRecord[]>([]);
  const [myPatientProfile, setMyPatientProfile] = React.useState<PatientRecord | null>(null);
  const [myScreenings, setMyScreenings] = React.useState<CheckinScreening[]>([]);

  const [activeSection, setActiveSection] = React.useState<'book' | 'appointments' | 'history'>('appointments');
  const [bookingModalOpen, setBookingModalOpen] = React.useState(false);
  const [eligibilityModalOpen, setEligibilityModalOpen] = React.useState(false);
  const [selfCheckinOpen, setSelfCheckinOpen] = React.useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('checkin') === '1';
    } catch {
      return false;
    }
  });
  const [bookingForm, setBookingForm] = React.useState({
    hn: userProfile?.linkedHn || 'NEW',
    patientName: userProfile?.displayName || '',
    phone: '',
    pttype: 'UC' as PtTypeCode,
    appointmentDate: todayDate,
    timeSlot: TIME_SLOTS[0],
    serviceType: DENTAL_PROCEDURE_CATALOG[0].procedureName,
    dentistName: 'จัดสรรตามตารางเวร',
    notes: '',
  });

  const [linkHnInput, setLinkHnInput] = React.useState(userProfile?.linkedHn || '');
  const [linkPhoneInput, setLinkPhoneInput] = React.useState('');
  const [linkLineIdInput, setLinkLineIdInput] = React.useState(userProfile?.lineUserId || '');

  const [busy, setBusy] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string>('');
  const [bookedFlexPreview, setBookedFlexPreview] = React.useState<{
    title: string;
    bodyText: string;
    hn: string;
    serviceType: string;
  } | null>(null);

  // Live queue board for patients
  React.useEffect(() => {
    const q = query(
      collection(db, 'queue_public_board'),
      where('queueDate', '==', todayDate),
      limit(30)
    );
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as PublicQueueBoardItem),
        }));
        list.sort((a, b) => a.queueNumber.localeCompare(b.queueNumber));
        setPublicQueues(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'queue_public_board')
    );
    return unsubscribe;
  }, [todayDate]);

  const loadPatientData = React.useCallback(async () => {
    if (!userProfile) return;
    const [appts, txs, pats, screenings] = await Promise.all([
      fetchAppointments('patient', userProfile.uid),
      fetchTreatments('patient', userProfile.uid),
      fetchPatients('patient', userProfile.uid),
      fetchMyCheckinScreenings(userProfile.uid),
    ]);
    setMyAppointments(appts);
    setMyTreatments(txs);
    setMyScreenings(screenings);
    if (pats.length > 0) {
      setMyPatientProfile(pats[0]);
      setBookingForm((prev) => ({
        ...prev,
        hn: pats[0].hn,
        patientName: `${pats[0].pname || ''}${pats[0].fname} ${pats[0].lname}`.trim(),
        phone: pats[0].phone || prev.phone,
        pttype: pats[0].pttype,
      }));
    }
  }, [userProfile]);

  React.useEffect(() => {
    loadPatientData();
  }, [loadPatientData]);

  const submitBookingValues = async (values: PatientBookingValues) => {
    if (!userProfile) return;
    setBusy(true);
    setFeedback('');
    try {
      await createAppointment({
        hn: values.hn.trim() || 'NEW',
        patientName: values.patientName.trim(),
        phone: values.phone.trim(),
        pttype: values.pttype,
        appointmentDate: values.appointmentDate,
        timeSlot: values.timeSlot,
        serviceType: values.serviceType,
        dentistName: values.dentistName || 'จัดสรรตามตารางเวร',
        status: 'pending',
        lineNotified: true,
        notes: values.notes.trim(),
      });

      setBookingForm({
        ...values,
        dentistName: values.dentistName || 'จัดสรรตามตารางเวร',
      });
      setBookedFlexPreview({
        title: 'รับคำขอนัดหมายทันตกรรมแล้ว',
        bodyText: `คุณ ${values.patientName} ได้ทำการจองนัดหมายวันที่ ${values.appointmentDate} เวลา ${values.timeSlot} น. เจ้าหน้าที่จะยืนยันและแจ้งเตือนผ่าน LINE OA`,
        hn: values.hn.trim() || 'NEW',
        serviceType: values.serviceType,
      });
      setBookingModalOpen(false);
      setActiveSection('appointments');
      setFeedback('บันทึกคำขอนัดหมายออนไลน์เรียบร้อยแล้ว');
      await loadPatientData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'ไม่สามารถส่งคำขอนัดหมายได้');
    } finally {
      setBusy(false);
    }
  };

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitBookingValues(bookingForm);
  };

  const handleLinkPatientHn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || !linkHnInput.trim()) return;
    setBusy(true);
    try {
      const cleanHn = linkHnInput.trim().replace(/[^a-zA-Z0-9_-]/g, '');
      await updateOwnUserLink(userProfile.uid, {
        linkedHn: cleanHn,
        lineUserId: linkLineIdInput.trim(),
      });
      if (!myPatientProfile) {
        const nameParts = (userProfile.displayName || 'ผู้รับบริการ').split(/\s+/);
        await savePatientRecord(
          {
            hn: cleanHn,
            pname: '',
            fname: nameParts[0] || 'ผู้รับบริการ',
            lname: nameParts.slice(1).join(' ') || '-',
            pttype: bookingForm.pttype,
            pttypeName: PTTYPE_LABELS[bookingForm.pttype],
            phone: linkPhoneInput.trim(),
            lineUserId: linkLineIdInput.trim(),
            ownerUid: userProfile.uid,
          },
          false
        );
      }
      await onProfileUpdated();
      await loadPatientData();
      setFeedback(`ผูกเลข HN ${cleanHn} กับบัญชีผู้ป่วยเรียบร้อยแล้ว`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'ไม่สามารถผูกเลข HN ได้');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyEligibility = async (
    payload: {
      pttype: PtTypeCode;
      hn?: string;
      cidMasked?: string;
      result?: EligibilityVerificationResult;
    },
    openBookingAfter: boolean
  ) => {
    setBookingForm((prev) => ({
      ...prev,
      pttype: payload.pttype,
      hn: payload.hn && payload.hn !== 'NEW' ? payload.hn : prev.hn,
    }));

    if (payload.hn && payload.hn !== 'NEW') {
      setLinkHnInput(payload.hn);
    }

    if (userProfile && myPatientProfile) {
      setBusy(true);
      try {
        await savePatientRecord(
          {
            ...myPatientProfile,
            pttype: payload.pttype,
            pttypeName: PTTYPE_LABELS[payload.pttype],
            ...(payload.cidMasked ? { cidMasked: payload.cidMasked } : {}),
          },
          true
        );
        await loadPatientData();
      } catch (err) {
        setFeedback(
          err instanceof Error ? err.message : 'ไม่สามารถบันทึกสิทธิ์ลงข้อมูลผู้ป่วยได้'
        );
      } finally {
        setBusy(false);
      }
    }

    setEligibilityModalOpen(false);
    setFeedback(`อัปเดตสิทธิ์การรักษาเป็น "${PTTYPE_LABELS[payload.pttype]}" เรียบร้อยแล้ว`);
    if (openBookingAfter) {
      setBookingModalOpen(true);
    }
  };

  const callingNow = publicQueues.filter((q) => q.status === 'calling');
  const waitingCount = publicQueues.filter((q) => q.status === 'waiting').length;
  const isStaff =
    userProfile &&
    (userProfile.role === 'admin' ||
      userProfile.role === 'dentist' ||
      userProfile.role === 'staff');

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar Contract: 3 zones */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            Don Phut DentalCare
          </span>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <button
              type="button"
              onClick={() => setBookingModalOpen(true)}
              className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 text-teal-700 dark:text-teal-400 font-semibold"
            >
              จองคิวออนไลน์
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('appointments')}
              className={`hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 ${
                activeSection === 'appointments' ? 'text-teal-700 dark:text-teal-400 font-semibold' : ''
              }`}
            >
              นัดหมายของฉัน
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('history')}
              className={`hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 ${
                activeSection === 'history' ? 'text-teal-700 dark:text-teal-400 font-semibold' : ''
              }`}
            >
              ประวัติการรักษา
            </button>
            <button
              type="button"
              onClick={() => onSwitchView('tv')}
              className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0"
            >
              ดูคิวหน้าห้องตรวจ
            </button>
            {isStaff && (
              <button
                type="button"
                onClick={() => onSwitchView('staff')}
                className="text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 whitespace-nowrap shrink-0"
              >
                ระบบเจ้าหน้าที่
              </button>
            )}
          </nav>

          <div className="shrink-0">
            {userProfile ? (
              <button
                type="button"
                onClick={() => signOutAccount()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                ออกจากระบบ
              </button>
            ) : (
              <button
                type="button"
                onClick={() => signInWithGoogle()}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap shrink-0"
              >
                เข้าสู่ระบบด้วย Google
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto p-6 space-y-6">
        {/* Live Queue Status Banner */}
        <section className="bg-slate-900 dark:bg-slate-900 border border-transparent dark:border-slate-800 text-white rounded-2xl p-6 grid grid-cols-1 md:grid-cols-[1fr_auto] gap-6 items-center">
          <div>
            <div className="text-xs font-medium text-teal-300">
              บริการทันตกรรมออนไลน์ โรงพยาบาลดอนพุด · จันทร์–ศุกร์ 08:30–16:00 น.
            </div>
            <h1 className="text-2xl font-bold mt-1 text-balance">
              นัดหมายทันตกรรม ตรวจสอบคิวเรียลไทม์ และประวัติการรักษา
            </h1>
            <p className="text-xs text-slate-300 mt-2 leading-relaxed">
              ขณะนี้มีผู้ป่วยรอตรวจหน้าห้องฟัน{' '}
              <span className="font-mono font-bold text-amber-300 tabular-nums">
                {waitingCount}
              </span>{' '}
              คิว
              {callingNow.length > 0 && (
                <>
                  {' '}
                  · คิวที่กำลังเรียก:{' '}
                  <span className="font-mono font-bold text-teal-300 tabular-nums">
                    {callingNow.map((c) => `${c.queueNumber} (${c.roomNumber})`).join(', ')}
                  </span>
                </>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setBookingModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-teal-600 rounded-lg hover:bg-teal-500 whitespace-nowrap shrink-0"
            >
              <CalendarPlus className="w-4 h-4" />
              จองคิวออนไลน์
            </button>
            <button
              type="button"
              onClick={() => setSelfCheckinOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg whitespace-nowrap shrink-0"
            >
              <QrCode className="w-4 h-4" />
              เช็กอินหน้าห้องฟัน
            </button>
            <button
              type="button"
              onClick={() => setEligibilityModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              ตรวจสอบสิทธิ์รักษา
            </button>
            <button
              type="button"
              onClick={() => onSwitchView('tv')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Monitor className="w-4 h-4 text-teal-400" />
              เปิดกระดานคิวเรียลไทม์
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium bg-slate-800 border border-slate-700 text-slate-200 rounded-lg hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-4 h-4 text-amber-300" />
                  <span>โหมดสว่าง</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-slate-300" />
                  <span>โหมดมืด</span>
                </>
              )}
            </button>
          </div>
        </section>

        {/* Mobile Section Switcher */}
        <div className="flex md:hidden gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg overflow-x-auto">
          <button
            type="button"
            onClick={() => setBookingModalOpen(true)}
            className="flex-1 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap bg-teal-700 text-white"
          >
            จองคิวออนไลน์
          </button>
          <button
            type="button"
            onClick={() => setSelfCheckinOpen(true)}
            className="flex-1 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap bg-emerald-700 text-white"
          >
            เช็กอิน QR
          </button>
          <button
            type="button"
            onClick={() => setEligibilityModalOpen(true)}
            className="flex-1 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap text-teal-800 dark:text-teal-300 bg-white/80 dark:bg-slate-900"
          >
            ตรวจสอบสิทธิ์
          </button>
          {(
            [
              ['appointments', 'นัดหมายของฉัน'],
              ['history', 'ประวัติรักษา'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveSection(id)}
              className={`flex-1 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                activeSection === id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {feedback && (
          <div className="bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 px-4 py-3 rounded-xl text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        {!userProfile ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-4">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              เข้าสู่ระบบเพื่อจองนัดหมายและดูประวัติการรักษาของคุณ
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
              ข้อมูลเวชระเบียนและประวัติการรักษาทันตกรรมจาก HOSxP จะถูกปกป้องสิทธิ์การเข้าถึงเฉพาะเจ้าของบัญชีเท่านั้น
            </p>
            <button
              type="button"
              onClick={() => signInWithGoogle()}
              className="px-5 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              เข้าสู่ระบบด้วยบัญชี Google
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6 items-start">
            <div className="space-y-6">
              {activeSection === 'book' && (
                <form
                  onSubmit={handleBookAppointment}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
                >
                  <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                    <CalendarPlus className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      จองคิวนัดหมายทันตกรรมออนไลน์
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div>
                      <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                        เลขประจำตัวผู้ป่วย HN (หากยังไม่ทราบระบุ NEW)
                      </label>
                      <input
                        type="text"
                        required
                        value={bookingForm.hn}
                        onChange={(e) => setBookingForm({ ...bookingForm, hn: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                        ชื่อ-นามสกุลผู้รับบริการ
                      </label>
                      <input
                        type="text"
                        required
                        value={bookingForm.patientName}
                        onChange={(e) =>
                          setBookingForm({ ...bookingForm, patientName: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">เบอร์โทรศัพท์ติดต่อ</label>
                      <input
                        type="text"
                        required
                        value={bookingForm.phone}
                        onChange={(e) => setBookingForm({ ...bookingForm, phone: e.target.value })}
                        placeholder="08X-XXX-XXXX"
                        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">สิทธิ์การรักษา</label>
                      <select
                        value={bookingForm.pttype}
                        onChange={(e) =>
                          setBookingForm({ ...bookingForm, pttype: e.target.value as PtTypeCode })
                        }
                        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                      >
                        {Object.entries(PTTYPE_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">วันที่ต้องการนัดหมาย</label>
                      <input
                        type="date"
                        required
                        min={todayDate}
                        value={bookingForm.appointmentDate}
                        onChange={(e) =>
                          setBookingForm({ ...bookingForm, appointmentDate: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">ช่วงเวลา</label>
                      <select
                        value={bookingForm.timeSlot}
                        onChange={(e) =>
                          setBookingForm({ ...bookingForm, timeSlot: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono"
                      >
                        {TIME_SLOTS.map((slot) => (
                          <option key={slot} value={slot}>
                            {slot} น.
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                        บริการทันตกรรมที่ต้องการรับบริการ
                      </label>
                      <select
                        value={bookingForm.serviceType}
                        onChange={(e) =>
                          setBookingForm({ ...bookingForm, serviceType: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                      >
                        {DENTAL_PROCEDURE_CATALOG.map((p) => (
                          <option key={p.tmCode} value={p.procedureName}>
                            {p.procedureName}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                        อาการเบื้องต้น / ประวัติแพ้ยา (ถ้ามี)
                      </label>
                      <textarea
                        rows={2}
                        value={bookingForm.notes}
                        onChange={(e) => setBookingForm({ ...bookingForm, notes: e.target.value })}
                        placeholder="เช่น เสียวฟันกรามล่างขวา หรือ แพ้ยา Penicillin"
                        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-5 py-2.5 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
                    >
                      ยืนยันส่งคำขอนัดหมาย
                    </button>
                  </div>
                </form>
              )}

              {bookedFlexPreview && (
                <LineFlexPreview
                  {...bookedFlexPreview}
                  deliveryMode="preview_simulation"
                  status="simulated"
                />
              )}

              {/* Today's Self Check-in & Risk Screening Status */}
              {myScreenings.filter((s) => s.screeningDate === todayDate && s.status !== 'cancelled').length > 0 && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        สถานะเช็กอินและผลคัดกรองวันนี้ ({todayDate})
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelfCheckinOpen(true)}
                      className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
                    >
                      + เช็กอินเพิ่ม
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {myScreenings
                      .filter((s) => s.screeningDate === todayDate && s.status !== 'cancelled')
                      .map((scr) => (
                        <div key={scr.id} className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div className="space-y-0.5">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {scr.serviceType}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400">
                              {scr.riskSummary || `ระดับความปวด ${scr.painScore}/10`}
                            </div>
                          </div>
                          <div className="text-right">
                            {scr.status === 'queued' && scr.assignedQueueNumber ? (
                              <div className="font-mono font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                                คิว {scr.assignedQueueNumber} · {scr.assignedRoom || 'ห้องตรวจ 1'}
                              </div>
                            ) : (
                              <div className="font-medium text-amber-700 dark:text-amber-400">
                                ส่งคัดกรองแล้ว · รอเจ้าหน้าที่ออกบัตรคิว
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {activeSection === 'appointments' && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">รายการนัดหมายของฉัน</h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setBookingModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      จองคิวใหม่
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {myAppointments.length === 0 ? (
                      <div className="p-8 text-center space-y-3">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          ยังไม่มีประวัติการจองนัดหมาย
                        </p>
                        <button
                          type="button"
                          onClick={() => setBookingModalOpen(true)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          เลือกวันเวลาและจองคิวออนไลน์
                        </button>
                      </div>
                    ) : (
                      myAppointments.map((a) => (
                        <div key={a.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                          <div>
                            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {a.serviceType}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                              {a.appointmentDate} · {a.timeSlot} น. · HN {a.hn}
                              {a.oappId ? ` · ${a.oappId}` : ''}
                            </div>
                            {a.dentistName && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                ทันตแพทย์: {a.dentistName}
                              </div>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="text-xs font-medium text-teal-700 dark:text-teal-400">
                              {a.status === 'pending' && 'รอเจ้าหน้าที่ยืนยัน'}
                              {a.status === 'confirmed' && 'ยืนยันนัดแล้ว'}
                              {a.status === 'checked_in' && 'เช็กอินรับคิวแล้ว'}
                              {a.status === 'completed' && 'ตรวจเสร็จสิ้น'}
                              {a.status === 'cancelled' && 'ยกเลิกแล้ว'}
                            </span>
                            {(a.status === 'pending' || a.status === 'confirmed') && a.id && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  a.id && updateAppointmentStatus(a.id, 'cancelled').then(loadPatientData)
                                }
                                className="px-3 py-1.5 text-xs text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/60"
                              >
                                ยกเลิกนัด
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setBookingForm((prev) => ({
                                  ...prev,
                                  serviceType: a.serviceType,
                                  dentistName: a.dentistName || 'จัดสรรตามตารางเวร',
                                  notes: a.notes || '',
                                }));
                                setBookingModalOpen(true);
                              }}
                              className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              นัดใหม่
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {activeSection === 'history' && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      ประวัติการรักษาทันตกรรมส่วนตัว (HOSxP)
                    </h2>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {myTreatments.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                        ยังไม่มีประวัติการรักษาที่ผูกกับบัญชีนี้ (สามารถแจ้งเจ้าหน้าที่ห้องบัตรให้ผูกเลข HN ใน HOSxP ของท่านได้)
                      </div>
                    ) : (
                      myTreatments.map((t) => (
                        <div key={t.id || t.vn} className="p-4 space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                              {t.visitDate} · ซี่ฟัน {t.toothNumber || '-'}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">{t.dentistName}</span>
                          </div>
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {t.procedureName}
                          </div>
                          {t.clinicalNote && (
                            <p className="text-xs text-slate-600 dark:text-slate-300">{t.clinicalNote}</p>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Right Sidebar: HN Link & LINE OA */}
            <aside className="space-y-6">
              <form
                onSubmit={handleLinkPatientHn}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs"
              >
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100 text-sm">
                  <UserCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>ข้อมูลผู้ป่วยและผูก HN</span>
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">เลข HN โรงพยาบาลดอนพุด</label>
                  <input
                    type="text"
                    value={linkHnInput}
                    onChange={(e) => setLinkHnInput(e.target.value)}
                    placeholder="เช่น 6700105"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">เบอร์โทรศัพท์</label>
                  <input
                    type="text"
                    value={linkPhoneInput}
                    onChange={(e) => setLinkPhoneInput(e.target.value)}
                    placeholder="08X-XXX-XXXX"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">LINE User ID (ถ้ามี)</label>
                  <input
                    type="text"
                    value={linkLineIdInput}
                    onChange={(e) => setLinkLineIdInput(e.target.value)}
                    placeholder="U..."
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg font-mono"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2 font-medium text-white bg-slate-900 dark:bg-teal-700 rounded-lg hover:bg-slate-800 dark:hover:bg-teal-600"
                >
                  บันทึกการผูกข้อมูล HN
                </button>
              </form>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100 text-sm">
                  <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>สิทธิ์การรักษาพยาบาล</span>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg p-3 space-y-1">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    สิทธิ์ที่ระบุในระบบปัจจุบัน
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {myPatientProfile?.pttypeName || PTTYPE_LABELS[bookingForm.pttype]}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEligibilityModalOpen(true)}
                  className="w-full py-2 font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/60"
                >
                  ตรวจสอบสิทธิ์ สปสช. / HOSxP
                </button>
              </div>

              <div className="bg-emerald-950 border border-transparent dark:border-emerald-900 text-white rounded-xl p-5 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
                  <MessageSquare className="w-4 h-4" />
                  <span>แจ้งเตือนผ่าน LINE OA</span>
                </div>
                <p className="text-xs text-emerald-100 leading-relaxed">
                  เพิ่มเพื่อน LINE Official Account{' '}
                  <span className="font-mono font-bold text-white">@donphutdental</span>{' '}
                  เพื่อรับข้อความยืนยันนัดหมายและแจ้งเตือนอัตโนมัติเมื่อใกล้ถึงคิวตรวจ
                </p>
              </div>
            </aside>
          </div>
        )}
      </main>

      <PatientBookingModal
        open={bookingModalOpen}
        onClose={() => setBookingModalOpen(false)}
        minDate={todayDate}
        userProfile={userProfile}
        initialValues={bookingForm}
        existingAppointments={myAppointments}
        busy={busy}
        onSubmit={submitBookingValues}
        onRequireSignIn={async () => {
          await signInWithGoogle();
        }}
      />

      <PatientEligibilityModal
        open={eligibilityModalOpen}
        onClose={() => setEligibilityModalOpen(false)}
        userProfile={userProfile}
        initialHn={myPatientProfile?.hn || userProfile?.linkedHn || bookingForm.hn}
        initialPtType={myPatientProfile?.pttype || bookingForm.pttype}
        busy={busy}
        onRequireSignIn={async () => {
          await signInWithGoogle();
        }}
        onApplyEligibility={handleApplyEligibility}
      />

      <PatientSelfCheckinModal
        open={selfCheckinOpen}
        onClose={() => setSelfCheckinOpen(false)}
        userProfile={userProfile}
        patientProfile={myPatientProfile}
        todayAppointments={myAppointments.filter((a) => a.appointmentDate === todayDate)}
        onRequireSignIn={async () => {
          await signInWithGoogle();
        }}
        onSubmitted={async () => {
          setFeedback('ส่งข้อมูลเช็กอินและแบบคัดกรองความเสี่ยงถึงแผนกทันตกรรมเรียบร้อยแล้ว');
          await loadPatientData();
        }}
      />
    </div>
  );
};
