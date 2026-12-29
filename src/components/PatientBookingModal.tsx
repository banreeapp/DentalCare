import React from 'react';
import { AlertCircle, Calendar, Clock, Stethoscope, UserRound, X } from 'lucide-react';
import {
  DENTAL_PROCEDURE_CATALOG,
  DENTIST_ROSTER,
  PTTYPE_LABELS,
  SLOT_PERIODS,
  TIME_SLOTS,
  type Appointment,
  type PtTypeCode,
  type UserProfile,
} from '../types/dental';

export interface PatientBookingValues {
  hn: string;
  patientName: string;
  phone: string;
  pttype: PtTypeCode;
  appointmentDate: string;
  timeSlot: string;
  serviceType: string;
  dentistName?: string;
  notes: string;
}

interface PatientBookingModalProps {
  open: boolean;
  onClose: () => void;
  minDate: string;
  userProfile: UserProfile | null;
  initialValues: PatientBookingValues;
  existingAppointments?: Appointment[];
  busy: boolean;
  onSubmit: (values: PatientBookingValues) => Promise<void>;
  onRequireSignIn: () => Promise<void>;
}

const SYMPTOM_PRESETS = [
  'ปวดฟัน',
  'เสียวฟันเวลาเคี้ยวหรือดื่มน้ำเย็น',
  'เหงือกบวม / มีเลือดออกขณะแปรงฟัน',
  'ฟันผุ / วัสดุอุดฟันหลุด',
  'ปวดฟันคุด',
  'ตรวจฟันและขูดหินปูนประจำปี',
];

const THAI_SHORT_WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const THAI_SHORT_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

function getNextWorkdays(startIso: string, count: number): Array<{ iso: string; label: string }> {
  const result: Array<{ iso: string; label: string }> = [];
  const cursor = new Date(`${startIso}T00:00:00`);
  let safety = 0;
  while (result.length < count && safety < 21) {
    const day = cursor.getDay();
    if (day !== 0 && day !== 6) {
      const y = cursor.getFullYear();
      const m = String(cursor.getMonth() + 1).padStart(2, '0');
      const d = String(cursor.getDate()).padStart(2, '0');
      result.push({
        iso: `${y}-${m}-${d}`,
        label: `${THAI_SHORT_WEEKDAYS[day]} ${cursor.getDate()} ${THAI_SHORT_MONTHS[cursor.getMonth()]}`,
      });
    }
    cursor.setDate(cursor.getDate() + 1);
    safety += 1;
  }
  return result;
}

export const PatientBookingModal: React.FC<PatientBookingModalProps> = ({
  open,
  onClose,
  minDate,
  userProfile,
  initialValues,
  existingAppointments = [],
  busy,
  onSubmit,
  onRequireSignIn,
}) => {
  const [form, setForm] = React.useState<PatientBookingValues>({
    ...initialValues,
    dentistName: initialValues.dentistName || 'จัดสรรตามตารางเวร',
  });

  React.useEffect(() => {
    if (open) {
      setForm({
        ...initialValues,
        dentistName: initialValues.dentistName || 'จัดสรรตามตารางเวร',
      });
    }
  }, [open, initialValues]);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const quickWorkdays = React.useMemo(() => getNextWorkdays(minDate, 5), [minDate]);

  if (!open) return null;

  const selectedDayObj = new Date(`${form.appointmentDate}T00:00:00`);
  const isSelectedWeekend =
    !Number.isNaN(selectedDayObj.getTime()) &&
    (selectedDayObj.getDay() === 0 || selectedDayObj.getDay() === 6);

  const activeBookingsOnDate = existingAppointments.filter(
    (a) =>
      a.appointmentDate === form.appointmentDate &&
      (a.status === 'pending' || a.status === 'confirmed' || a.status === 'checked_in')
  );
  const hasSameSlotBooking = activeBookingsOnDate.some((a) => a.timeSlot === form.timeSlot);

  const morningSlots = TIME_SLOTS.filter((s) => SLOT_PERIODS[s]?.session === 'เช้า');
  const afternoonSlots = TIME_SLOTS.filter((s) => SLOT_PERIODS[s]?.session === 'บ่าย');

  const toggleSymptom = (symptom: string) => {
    const current = form.notes.trim();
    if (!current) {
      setForm({ ...form, notes: symptom });
      return;
    }
    if (current.includes(symptom)) {
      const next = current
        .split('·')
        .map((s) => s.trim())
        .filter((s) => s && s !== symptom)
        .join(' · ');
      setForm({ ...form, notes: next });
      return;
    }
    setForm({ ...form, notes: `${current} · ${symptom}` });
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmit(form);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="patient-booking-modal-title"
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2
              id="patient-booking-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              จองคิวนัดหมายทันตกรรมออนไลน์
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              แผนกทันตกรรม โรงพยาบาลดอนพุด · จันทร์–ศุกร์ 08:30–16:00 น. (แจ้งยืนยันผ่าน LINE OA)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างจองคิว"
            className="p-2 text-slate-400 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!userProfile ? (
          <div className="p-8 text-center space-y-4">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              กรุณาเข้าสู่ระบบด้วยบัญชี Google เพื่อยืนยันตัวตนและติดตามสถานะนัดหมายผ่าน LINE OA
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={onRequireSignIn}
                className="px-5 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
              >
                เข้าสู่ระบบด้วย Google
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleFormSubmit} className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
            {/* 1. Service Selection */}
            <div className="space-y-2.5">
              <label className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100 text-sm">
                <Stethoscope className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <span>1. เลือกบริการทันตกรรม</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {DENTAL_PROCEDURE_CATALOG.map((proc) => {
                  const selected = form.serviceType === proc.procedureName;
                  return (
                    <button
                      key={proc.tmCode}
                      type="button"
                      onClick={() => setForm({ ...form, serviceType: proc.procedureName })}
                      className={`text-left px-3.5 py-2.5 rounded-xl border transition-colors ${
                        selected
                          ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-600 dark:border-teal-500 text-teal-900 dark:text-teal-100'
                          : 'bg-white dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="font-semibold leading-snug">{proc.procedureName}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        หมวด: {proc.category}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Date & Time Slot Selection */}
            <div className="space-y-4 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100 text-sm">
                    <Calendar className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <span>2. เลือกวันนัดหมาย (วันทำการ จันทร์–ศุกร์)</span>
                  </label>
                  <input
                    type="date"
                    required
                    min={minDate}
                    value={form.appointmentDate}
                    onChange={(e) => setForm({ ...form, appointmentDate: e.target.value })}
                    className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg font-mono text-xs focus:outline-none focus:border-teal-600"
                  />
                </div>

                {/* Quick 5-Workday Strip */}
                <div className="flex flex-wrap gap-1.5">
                  {quickWorkdays.map((d) => {
                    const active = form.appointmentDate === d.iso;
                    return (
                      <button
                        key={d.iso}
                        type="button"
                        onClick={() => setForm({ ...form, appointmentDate: d.iso })}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-teal-700 border-teal-700 text-white'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>

                {isSelectedWeekend && (
                  <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 px-3 py-2 rounded-lg flex items-center gap-2 text-[11px]">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>
                      วันที่เลือกตรงกับวันเสาร์–อาทิตย์ แผนกทันตกรรม รพ.ดอนพุด เปิดบริการปกติวันจันทร์–ศุกร์
                    </span>
                  </div>
                )}
              </div>

              {/* Morning & Afternoon Slot Selection */}
              <div className="space-y-3">
                <label className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100 text-sm">
                  <Clock className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>เลือกช่วงเวลาที่สะดวก</span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      ช่วงเช้า (08:30 – 11:30 น.)
                    </div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {morningSlots.map((slot) => {
                        const active = form.timeSlot === slot;
                        const alreadyMine = activeBookingsOnDate.some((a) => a.timeSlot === slot);
                        return (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => setForm({ ...form, timeSlot: slot })}
                            className={`px-3 py-2 rounded-lg border font-mono text-xs font-medium tabular-nums flex items-center justify-between transition-colors ${
                              active
                                ? 'bg-teal-700 border-teal-700 dark:bg-teal-600 dark:border-teal-500 text-white'
                                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                            }`}
                          >
                            <span>{slot} น.</span>
                            {alreadyMine && (
                              <span
                                className={`font-sans text-[10px] ${
                                  active ? 'text-teal-100' : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                มีนัดแล้ว
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      ช่วงบ่าย (13:00 – 16:00 น.)
                    </div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {afternoonSlots.map((slot) => {
                        const active = form.timeSlot === slot;
                        const alreadyMine = activeBookingsOnDate.some((a) => a.timeSlot === slot);
                        return (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => setForm({ ...form, timeSlot: slot })}
                            className={`px-3 py-2 rounded-lg border font-mono text-xs font-medium tabular-nums flex items-center justify-between transition-colors ${
                              active
                                ? 'bg-teal-700 border-teal-700 dark:bg-teal-600 dark:border-teal-500 text-white'
                                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                            }`}
                          >
                            <span>{slot} น.</span>
                            {alreadyMine && (
                              <span
                                className={`font-sans text-[10px] ${
                                  active ? 'text-teal-100' : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                มีนัดแล้ว
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {hasSameSlotBooking && (
                  <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 px-3 py-2 rounded-lg flex items-center gap-2 text-[11px]">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>
                      คุณมีรายการนัดหมายในช่วงเวลา {form.timeSlot} น. ของวันที่ {form.appointmentDate} อยู่แล้ว
                    </span>
                  </div>
                )}
              </div>

              {/* Preferred Dentist */}
              <div>
                <label className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300 mb-1">
                  <UserRound className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  <span>ทันตแพทย์ที่ต้องการนัดหมาย (ถ้ามี)</span>
                </label>
                <select
                  value={form.dentistName || 'จัดสรรตามตารางเวร'}
                  onChange={(e) => setForm({ ...form, dentistName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600"
                >
                  <option value="จัดสรรตามตารางเวร">จัดสรรตามตารางเวร (แนะนำ · ได้คิวเร็วที่สุด)</option>
                  {DENTIST_ROSTER.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 3. Patient Contact & Symptoms */}
            <div className="space-y-4 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
                3. ข้อมูลผู้รับบริการและอาการเบื้องต้น
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ชื่อ-นามสกุลผู้รับบริการ
                  </label>
                  <input
                    type="text"
                    required
                    value={form.patientName}
                    onChange={(e) => setForm({ ...form, patientName: e.target.value })}
                    placeholder="เช่น นายสมชาย ใจดี"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:border-teal-600 dark:focus:border-teal-500"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    เบอร์โทรศัพท์ติดต่อ
                  </label>
                  <input
                    type="text"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="08X-XXX-XXXX"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:border-teal-600 dark:focus:border-teal-500"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    เลขประจำตัวผู้ป่วย HN (ไม่ทราบระบุ NEW)
                  </label>
                  <input
                    type="text"
                    required
                    value={form.hn}
                    onChange={(e) => setForm({ ...form, hn: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg font-mono focus:outline-none focus:border-teal-600 dark:focus:border-teal-500"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    สิทธิ์การรักษา
                  </label>
                  <select
                    value={form.pttype}
                    onChange={(e) => setForm({ ...form, pttype: e.target.value as PtTypeCode })}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-500"
                  >
                    {Object.entries(PTTYPE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block font-medium text-slate-700 dark:text-slate-300">
                  เลือกอาการเบื้องต้นที่พบ (คลิกเลือกได้หลายข้อ)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {SYMPTOM_PRESETS.map((symptom) => {
                    const active = form.notes.includes(symptom);
                    return (
                      <button
                        key={symptom}
                        type="button"
                        onClick={() => toggleSymptom(symptom)}
                        className={`px-2.5 py-1.5 rounded-md border text-[11px] font-medium transition-colors ${
                          active
                            ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-600 dark:border-teal-500 text-teal-800 dark:text-teal-200'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        {symptom}
                      </button>
                    );
                  })}
                </div>
                <textarea
                  rows={3}
                  maxLength={380}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="ระบุอาการเพิ่มเติม ตำแหน่งซี่ฟันที่ปวด หรือประวัติการแพ้ยา / โรคประจำตัว..."
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:border-teal-600 dark:focus:border-teal-500"
                />
              </div>
            </div>

            {/* Footer Actions */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors"
              >
                {busy ? 'กำลังบันทึกนัดหมาย...' : 'ยืนยันจองคิวออนไลน์'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
