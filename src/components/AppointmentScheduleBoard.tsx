import React from 'react';
import {
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  Database,
  Edit3,
  FileSpreadsheet,
  Plus,
  Search,
  Send,
  X,
} from 'lucide-react';
import {
  DENTAL_PROCEDURE_CATALOG,
  DENTIST_ROSTER,
  MAX_APPOINTMENTS_PER_SLOT,
  PTTYPE_LABELS,
  SLOT_PERIODS,
  TIME_SLOTS,
  type Appointment,
  type AppointmentStatus,
  type PatientRecord,
  type PtTypeCode,
} from '../types/dental';
import { exportAppointmentsToCsv } from '../lib/hosxpCsv';
import { triggerHosxpGatewaySync } from '../lib/lineClient';

interface AppointmentScheduleBoardProps {
  todayDate: string;
  appointments: Appointment[];
  patients: PatientRecord[];
  apptFilter: 'all' | AppointmentStatus;
  onFilterChange: (filter: 'all' | AppointmentStatus) => void;
  showNewApptForm: boolean;
  onToggleNewApptForm: (show: boolean) => void;
  newAppt: {
    hn: string;
    patientName: string;
    phone: string;
    pttype: PtTypeCode;
    appointmentDate: string;
    timeSlot: string;
    serviceType: string;
    dentistName: string;
    notes: string;
  };
  onNewApptChange: (next: AppointmentScheduleBoardProps['newAppt']) => void;
  busyAction: boolean;
  onCreateAppointment: (e: React.FormEvent) => Promise<void>;
  onConfirmAndNotify: (appt: Appointment) => Promise<void>;
  onCheckIn: (appt: Appointment) => Promise<void>;
  onCancelAppointment: (appt: Appointment) => Promise<void>;
  onUpdateAppointment: (
    appointmentId: string,
    updates: {
      appointmentDate?: string;
      timeSlot?: string;
      serviceType?: string;
      dentistName?: string;
      notes?: string;
      oappId?: string;
    }
  ) => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const APPT_STATUS_META: Record<AppointmentStatus, { label: string; textClass: string }> = {
  pending: { label: 'รอยืนยัน', textClass: 'text-amber-700 dark:text-amber-400 font-medium' },
  confirmed: { label: 'ยืนยันนัดแล้ว', textClass: 'text-emerald-700 dark:text-emerald-400 font-medium' },
  checked_in: { label: 'เช็กอินรับคิวแล้ว', textClass: 'text-teal-700 dark:text-teal-400 font-medium' },
  completed: { label: 'ตรวจเสร็จสิ้น', textClass: 'text-slate-600 dark:text-slate-400' },
  cancelled: { label: 'ยกเลิก', textClass: 'text-rose-700 dark:text-rose-400' },
};

const THAI_WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

function addDaysIso(baseDate: string, days: number): string {
  const dt = new Date(`${baseDate}T00:00:00`);
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const AppointmentScheduleBoard: React.FC<AppointmentScheduleBoardProps> = ({
  todayDate,
  appointments,
  patients,
  apptFilter,
  onFilterChange,
  showNewApptForm,
  onToggleNewApptForm,
  newAppt,
  onNewApptChange,
  busyAction,
  onCreateAppointment,
  onConfirmAndNotify,
  onCheckIn,
  onCancelAppointment,
  onUpdateAppointment,
  onNotify,
}) => {
  const [viewMode, setViewMode] = React.useState<'schedule' | 'list'>('schedule');
  const [scheduleDate, setScheduleDate] = React.useState(todayDate);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [editingAppt, setEditingAppt] = React.useState<Appointment | null>(null);
  const [editForm, setEditForm] = React.useState({
    appointmentDate: '',
    timeSlot: TIME_SLOTS[0],
    dentistName: DENTIST_ROSTER[0],
    serviceType: DENTAL_PROCEDURE_CATALOG[0].procedureName,
    oappId: '',
    notes: '',
  });
  const [pushingId, setPushingId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!editingAppt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditingAppt(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingAppt]);

  const upcomingDays = React.useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const iso = addDaysIso(todayDate, i);
        const dt = new Date(`${iso}T00:00:00`);
        const dayIdx = dt.getDay();
        const activeCount = appointments.filter(
          (a) => a.appointmentDate === iso && a.status !== 'cancelled'
        ).length;
        return {
          iso,
          weekday: THAI_WEEKDAYS[dayIdx],
          dayNum: iso.slice(8, 10),
          isWeekend: dayIdx === 0 || dayIdx === 6,
          activeCount,
        };
      }),
    [todayDate, appointments]
  );

  const filteredAppointments = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return appointments.filter((a) => {
      if (apptFilter !== 'all' && a.status !== apptFilter) return false;
      if (!q) return true;
      return (
        a.hn.toLowerCase().includes(q) ||
        a.patientName.toLowerCase().includes(q) ||
        a.serviceType.toLowerCase().includes(q) ||
        (a.oappId || '').toLowerCase().includes(q)
      );
    });
  }, [appointments, apptFilter, searchQuery]);

  const dayAppointments = React.useMemo(
    () => filteredAppointments.filter((a) => a.appointmentDate === scheduleDate),
    [filteredAppointments, scheduleDate]
  );

  const activeCountsBySlotForDate = React.useCallback(
    (dateStr: string) => {
      const counts = new Map<string, number>();
      for (const slot of TIME_SLOTS) counts.set(slot, 0);
      for (const a of appointments) {
        if (a.appointmentDate === dateStr && a.status !== 'cancelled') {
          counts.set(a.timeSlot, (counts.get(a.timeSlot) || 0) + 1);
        }
      }
      return counts;
    },
    [appointments]
  );

  const slotCountsForScheduleDate = React.useMemo(
    () => activeCountsBySlotForDate(scheduleDate),
    [activeCountsBySlotForDate, scheduleDate]
  );

  const slotCountsForNewFormDate = React.useMemo(
    () => activeCountsBySlotForDate(newAppt.appointmentDate),
    [activeCountsBySlotForDate, newAppt.appointmentDate]
  );

  const handleHnAutoFill = (hnVal: string) => {
    const clean = hnVal.trim();
    const matched = patients.find((p) => p.hn === clean);
    if (matched) {
      onNewApptChange({
        ...newAppt,
        hn: hnVal,
        patientName: `${matched.pname || ''}${matched.fname} ${matched.lname}`.trim(),
        phone: matched.phone || newAppt.phone,
        pttype: matched.pttype,
      });
    } else {
      onNewApptChange({ ...newAppt, hn: hnVal });
    }
  };

  const handleBookIntoSlot = (slot: string) => {
    onNewApptChange({
      ...newAppt,
      appointmentDate: scheduleDate,
      timeSlot: slot,
    });
    onToggleNewApptForm(true);
  };

  const openEditModal = (appt: Appointment) => {
    setEditingAppt(appt);
    setEditForm({
      appointmentDate: appt.appointmentDate,
      timeSlot: appt.timeSlot,
      dentistName: appt.dentistName || DENTIST_ROSTER[0],
      serviceType: appt.serviceType,
      oappId: appt.oappId || '',
      notes: appt.notes || '',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAppt?.id) return;
    await onUpdateAppointment(editingAppt.id, {
      appointmentDate: editForm.appointmentDate,
      timeSlot: editForm.timeSlot,
      dentistName: editForm.dentistName,
      serviceType: editForm.serviceType,
      oappId: editForm.oappId.trim(),
      notes: editForm.notes.trim(),
    });
    setEditingAppt(null);
  };

  const handlePushToHosxpOapp = async (appt: Appointment) => {
    if (!appt.id) return;
    setPushingId(appt.id);
    try {
      const res = await triggerHosxpGatewaySync('push_appointment', {
        oappId: appt.oappId,
        hn: appt.hn,
        nextdate: appt.appointmentDate,
        nexttime: appt.timeSlot,
        appCause: appt.serviceType,
        doctor: appt.dentistName,
        note: appt.notes,
      });
      if (res.connected) {
        onNotify('success', `ส่งใบนัด ${appt.oappId || appt.hn} เข้าตาราง HOSxP (oapp) แล้ว`);
      } else {
        onNotify(
          'success',
          res.message || 'บันทึกใบนัดพร้อมส่งออก HOSxP CSV (oapp) เรียบร้อยแล้ว'
        );
      }
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'ไม่สามารถส่งข้อมูลนัดหมายเข้า HOSxP ได้'
      );
    } finally {
      setPushingId(null);
    }
  };

  const handleExportOappCsv = () => {
    const csv = exportAppointmentsToCsv(filteredAppointments);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `donphut-oapp-appointments-${scheduleDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const pendingCount = appointments.filter((a) => a.status === 'pending').length;

  return (
    <div className="space-y-6">
      {/* Control Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {/* Schedule vs List Switcher */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setViewMode('schedule')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'schedule'
                    ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <CalendarClock className="w-3.5 h-3.5" />
                ตารางนัดรายช่วงเวลา
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'list'
                    ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                รายการทั้งหมด ({appointments.length})
              </button>
            </div>

            {pendingCount > 0 && (
              <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                รอยืนยันนัด {pendingCount} รายการ
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportOappCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              ส่งออก HOSxP (oapp)
            </button>

            <button
              type="button"
              onClick={() => onToggleNewApptForm(!showNewApptForm)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              เพิ่มนัดหมายใหม่ (oapp)
            </button>
          </div>
        </div>

        {/* Status Filter & Search Bar */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(
              [
                ['all', 'ทั้งหมด'],
                ['pending', 'รอยืนยัน'],
                ['confirmed', 'ยืนยันแล้ว'],
                ['checked_in', 'เช็กอินแล้ว'],
                ['cancelled', 'ยกเลิก'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => onFilterChange(val)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  apptFilter === val
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px] flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหา HN / ชื่อ / รหัส OAPP..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </div>
        </div>
      </div>

      {/* New Appointment Form with HN Auto-Lookup */}
      {showNewApptForm && (
        <form
          onSubmit={onCreateAppointment}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              สร้างใบนัดหมายทันตกรรม (oapp)
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              พิมพ์เลข HN เพื่อดึงชื่อและเบอร์โทรจากเวชระเบียน HOSxP อัตโนมัติ
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                เลข HN ผู้ป่วย
              </label>
              <input
                type="text"
                required
                list="hosxp-patient-hn-list"
                placeholder="เช่น 6700101"
                value={newAppt.hn}
                onChange={(e) => handleHnAutoFill(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg font-mono"
              />
              <datalist id="hosxp-patient-hn-list">
                {patients.slice(0, 40).map((p) => (
                  <option key={p.hn} value={p.hn}>
                    {`${p.pname || ''}${p.fname} ${p.lname}`}
                  </option>
                ))}
              </datalist>
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                ชื่อ-นามสกุลผู้รับบริการ
              </label>
              <input
                type="text"
                required
                placeholder="ชื่อ-นามสกุลผู้ป่วย"
                value={newAppt.patientName}
                onChange={(e) => onNewApptChange({ ...newAppt, patientName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                เบอร์โทรศัพท์
              </label>
              <input
                type="text"
                placeholder="08X-XXX-XXXX"
                value={newAppt.phone}
                onChange={(e) => onNewApptChange({ ...newAppt, phone: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                วันที่นัดหมาย
              </label>
              <input
                type="date"
                required
                value={newAppt.appointmentDate}
                onChange={(e) =>
                  onNewApptChange({ ...newAppt, appointmentDate: e.target.value })
                }
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                ช่วงเวลานัด (สูงสุด {MAX_APPOINTMENTS_PER_SLOT} เตียง/รอบ)
              </label>
              <select
                value={newAppt.timeSlot}
                onChange={(e) => onNewApptChange({ ...newAppt, timeSlot: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono"
              >
                {TIME_SLOTS.map((s) => {
                  const used = slotCountsForNewFormDate.get(s) || 0;
                  return (
                    <option key={s} value={s}>
                      {s} น. (จองแล้ว {used}/{MAX_APPOINTMENTS_PER_SLOT})
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                ทันตแพทย์ผู้ดูแล
              </label>
              <select
                value={newAppt.dentistName}
                onChange={(e) => onNewApptChange({ ...newAppt, dentistName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                {DENTIST_ROSTER.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                สิทธิ์การรักษา
              </label>
              <select
                value={newAppt.pttype}
                onChange={(e) =>
                  onNewApptChange({ ...newAppt, pttype: e.target.value as PtTypeCode })
                }
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                {Object.entries(PTTYPE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                บริการทันตกรรมที่นัดหมาย
              </label>
              <select
                value={newAppt.serviceType}
                onChange={(e) => onNewApptChange({ ...newAppt, serviceType: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                {DENTAL_PROCEDURE_CATALOG.map((p) => (
                  <option key={p.tmCode} value={p.procedureName}>
                    {p.procedureName}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                หมายเหตุ / อาการเบื้องต้น
              </label>
              <input
                type="text"
                value={newAppt.notes}
                onChange={(e) => onNewApptChange({ ...newAppt, notes: e.target.value })}
                placeholder="เช่น นัดถอดไหม / ตรวจติดตามหลังอุดฟัน"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => onToggleNewApptForm(false)}
              className="px-3 py-2 text-xs text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={busyAction}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              บันทึกนัดหมาย
            </button>
          </div>
        </form>
      )}

      {/* VIEW 1: SCHEDULE BOARD */}
      {viewMode === 'schedule' ? (
        <div className="space-y-4">
          {/* 7-Day Date Strip */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              {upcomingDays.map((d) => {
                const selected = scheduleDate === d.iso;
                return (
                  <button
                    key={d.iso}
                    type="button"
                    onClick={() => setScheduleDate(d.iso)}
                    className={`px-3 py-2 rounded-lg border text-center min-w-[74px] transition-colors shrink-0 ${
                      selected
                        ? 'bg-teal-700 border-teal-700 text-white'
                        : d.isWeekend
                          ? 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    <div className="text-[11px] font-medium">
                      {d.weekday} {d.dayNum}
                    </div>
                    <div
                      className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                        selected ? 'text-teal-100' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {d.activeCount} นัด
                    </div>
                  </button>
                );
              })}
            </div>

            <label className="inline-flex items-center gap-2 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 bg-slate-50 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 shrink-0">
              <Calendar className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <input
                type="date"
                value={scheduleDate}
                onChange={(e) => setScheduleDate(e.target.value)}
                className="bg-transparent font-mono text-xs focus:outline-none tabular-nums dark:text-slate-100"
              />
            </label>
          </div>

          {/* Time-Slot Matrix */}
          <div className="grid grid-cols-1 gap-3">
            {TIME_SLOTS.map((slot) => {
              const slotAppts = dayAppointments.filter((a) => a.timeSlot === slot);
              const activeInSlot = slotCountsForScheduleDate.get(slot) || 0;
              const isFull = activeInSlot >= MAX_APPOINTMENTS_PER_SLOT;
              const period = SLOT_PERIODS[slot]?.session || 'เช้า';

              return (
                <div
                  key={slot}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
                >
                  <div className="px-5 py-3 bg-slate-50/70 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {slot} น.
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        ช่วง{period} · จองแล้ว{' '}
                        <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                          {activeInSlot}/{MAX_APPOINTMENTS_PER_SLOT}
                        </span>{' '}
                        เตียง
                      </span>
                      <span
                        className={`text-[11px] font-medium ${
                          isFull
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {isFull
                          ? 'เต็มแล้ว'
                          : `ว่างอีก ${MAX_APPOINTMENTS_PER_SLOT - activeInSlot} เตียง`}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleBookIntoSlot(slot)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/60 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      นัดลงช่วงเวลานี้
                    </button>
                  </div>

                  {slotAppts.length === 0 ? (
                    <div className="px-5 py-4 text-xs text-slate-400 dark:text-slate-500">
                      ยังไม่มีนัดหมายในช่วงเวลา {slot} น. ของวันที่ {scheduleDate}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {slotAppts.map((a) => {
                        const meta = APPT_STATUS_META[a.status];
                        return (
                          <div
                            key={a.id}
                            className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                          >
                            <div className="space-y-0.5 min-w-[220px]">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-semibold text-slate-900 dark:text-slate-100">
                                  {a.patientName}
                                </span>
                                <span className="text-slate-400">·</span>
                                <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                                  HN {a.hn}
                                </span>
                                {a.oappId && (
                                  <>
                                    <span className="text-slate-400">·</span>
                                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                      {a.oappId}
                                    </span>
                                  </>
                                )}
                              </div>
                              <div className="text-xs text-slate-700 dark:text-slate-300">
                                {a.serviceType} ·{' '}
                                <span className="text-slate-500 dark:text-slate-400">
                                  {a.dentistName || 'จัดสรรตามตารางเวร'}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                <span className={meta.textClass}>{meta.label}</span>
                                {a.lineNotified && (
                                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                                    <CheckCircle2 className="w-3 h-3" />
                                    แจ้ง LINE OA แล้ว
                                  </span>
                                )}
                                {a.notes && (
                                  <span className="text-slate-500 dark:text-slate-400">
                                    · {a.notes}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {a.status === 'pending' && (
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() => onConfirmAndNotify(a)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                                >
                                  <Send className="w-3 h-3" />
                                  ยืนยัน + LINE
                                </button>
                              )}
                              {(a.status === 'pending' || a.status === 'confirmed') && (
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() => onCheckIn(a)}
                                  className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap"
                                >
                                  เช็กอินรับคิว
                                </button>
                              )}
                              {a.status !== 'completed' && (
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() => openEditModal(a)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  เลื่อน/แก้ไข
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={pushingId === a.id}
                                onClick={() => handlePushToHosxpOapp(a)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                              >
                                <Database className="w-3 h-3 text-teal-700 dark:text-teal-400" />
                                {pushingId === a.id ? 'กำลังส่ง...' : 'ซิงก์ oapp'}
                              </button>
                              {a.status !== 'completed' && a.status !== 'cancelled' && (
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() => onCancelAppointment(a)}
                                  className="px-2.5 py-1.5 text-xs text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-lg whitespace-nowrap"
                                >
                                  ยกเลิก
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* VIEW 2: FULL LIST TABLE */
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">วันที่ / ช่วงเวลา</th>
                  <th className="py-3 px-4">HN / ผู้รับบริการ</th>
                  <th className="py-3 px-4">บริการ / ทันตแพทย์</th>
                  <th className="py-3 px-4">สถานะ</th>
                  <th className="py-3 px-4 text-right">การดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredAppointments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500 dark:text-slate-400">
                      ไม่มีรายการนัดหมายในหมวดนี้
                    </td>
                  </tr>
                ) : (
                  filteredAppointments.map((a) => {
                    const meta = APPT_STATUS_META[a.status];
                    return (
                      <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {a.appointmentDate}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {a.timeSlot} น.
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {a.patientName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            HN {a.hn} · {a.phone || '-'}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-slate-800 dark:text-slate-200">{a.serviceType}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {a.dentistName || 'จัดสรรตามตารางเวร'}
                            {a.notes ? ` · ${a.notes}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={meta.textClass}>{meta.label}</span>
                          {a.lineNotified && (
                            <div className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                              แจ้ง LINE แล้ว
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                          {a.status === 'pending' && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => onConfirmAndNotify(a)}
                              className="px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                            >
                              ยืนยัน + LINE
                            </button>
                          )}
                          {(a.status === 'pending' || a.status === 'confirmed') && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => onCheckIn(a)}
                              className="px-2.5 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
                            >
                              เช็กอินรับคิว
                            </button>
                          )}
                          {a.status !== 'completed' && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => openEditModal(a)}
                              className="px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              แก้ไข
                            </button>
                          )}
                          {a.status !== 'completed' && a.status !== 'cancelled' && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => onCancelAppointment(a)}
                              className="px-2.5 py-1.5 text-xs text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-lg"
                            >
                              ยกเลิก
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Reschedule / Edit Appointment Modal */}
      {editingAppt && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setEditingAppt(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-appt-modal-title"
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3
                  id="edit-appt-modal-title"
                  className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                >
                  เลื่อนนัด / แก้ไขตารางนัดหมาย ({editingAppt.patientName})
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                  HN {editingAppt.hn}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAppt(null)}
                aria-label="ปิดหน้าต่างแก้ไขนัดหมาย"
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  วันที่นัดใหม่
                </label>
                <input
                  type="date"
                  required
                  value={editForm.appointmentDate}
                  onChange={(e) =>
                    setEditForm({ ...editForm, appointmentDate: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  ช่วงเวลา
                </label>
                <select
                  value={editForm.timeSlot}
                  onChange={(e) => setEditForm({ ...editForm, timeSlot: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg font-mono"
                >
                  {TIME_SLOTS.map((s) => (
                    <option key={s} value={s}>
                      {s} น.
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  ทันตแพทย์
                </label>
                <select
                  value={editForm.dentistName}
                  onChange={(e) => setEditForm({ ...editForm, dentistName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg"
                >
                  {DENTIST_ROSTER.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  รหัสใบนัด HOSxP (oapp_id)
                </label>
                <input
                  type="text"
                  value={editForm.oappId}
                  onChange={(e) => setEditForm({ ...editForm, oappId: e.target.value })}
                  placeholder="เช่น OAPP67122901"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  บริการทันตกรรม
                </label>
                <select
                  value={editForm.serviceType}
                  onChange={(e) => setEditForm({ ...editForm, serviceType: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg"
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
                  หมายเหตุ
                </label>
                <textarea
                  rows={2}
                  value={editForm.notes}
                  onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditingAppt(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={busyAction}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
              >
                บันทึกการเปลี่ยนแปลง
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
