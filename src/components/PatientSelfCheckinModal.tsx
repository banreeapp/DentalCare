import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  QrCode,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  DENTAL_PROCEDURE_CATALOG,
  PTTYPE_LABELS,
  type Appointment,
  type CheckinScreening,
  type PatientRecord,
  type PtTypeCode,
  type UserProfile,
} from '../types/dental';
import {
  evaluateScreeningRisk,
  submitCheckinScreening,
  todayIsoDate,
} from '../lib/dentalService';

interface PatientSelfCheckinModalProps {
  open: boolean;
  onClose: () => void;
  userProfile: UserProfile | null;
  patientProfile: PatientRecord | null;
  todayAppointments: Appointment[];
  onRequireSignIn: () => Promise<void>;
  onSubmitted: (screening: CheckinScreening) => Promise<void>;
}

export const PatientSelfCheckinModal: React.FC<PatientSelfCheckinModalProps> = ({
  open,
  onClose,
  userProfile,
  patientProfile,
  todayAppointments,
  onRequireSignIn,
  onSubmitted,
}) => {
  const [todayDate] = React.useState(() => todayIsoDate());
  const [selectedApptId, setSelectedApptId] = React.useState<string>('');
  const [hn, setHn] = React.useState('');
  const [patientName, setPatientName] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [pttype, setPtType] = React.useState<PtTypeCode>('UC');
  const [serviceType, setServiceType] = React.useState(DENTAL_PROCEDURE_CATALOG[0].procedureName);
  const [chiefComplaint, setChiefComplaint] = React.useState('');
  const [painScore, setPainScore] = React.useState<number>(2);
  const [hasDrugAllergy, setHasDrugAllergy] = React.useState(false);
  const [allergyDetail, setAllergyDetail] = React.useState('');
  const [takesAnticoagulant, setTakesAnticoagulant] = React.useState(false);
  const [hasUncontrolledChronic, setHasUncontrolledChronic] = React.useState(false);
  const [isPregnant, setIsPregnant] = React.useState(false);
  const [hasFeverOrSwelling, setHasFeverOrSwelling] = React.useState(false);
  const [consentAccepted, setConsentAccepted] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState('');
  const [completedScreening, setCompletedScreening] = React.useState<CheckinScreening | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setCompletedScreening(null);
    const defaultHn = patientProfile?.hn || userProfile?.linkedHn || 'NEW';
    const defaultName = patientProfile
      ? `${patientProfile.pname || ''}${patientProfile.fname} ${patientProfile.lname}`.trim()
      : userProfile?.displayName || '';
    setHn(defaultHn);
    setPatientName(defaultName);
    setPhone(patientProfile?.phone || '');
    setPtType(patientProfile?.pttype || 'UC');

    if (patientProfile?.allergy && !patientProfile.allergy.includes('ไม่มี')) {
      setHasDrugAllergy(true);
      setAllergyDetail(patientProfile.allergy);
    } else {
      setHasDrugAllergy(false);
      setAllergyDetail('');
    }
    if (patientProfile?.chronicDisease && !patientProfile.chronicDisease.includes('ไม่มี')) {
      setHasUncontrolledChronic(true);
    } else {
      setHasUncontrolledChronic(false);
    }

    const activeAppt = todayAppointments.find(
      (a) => a.status === 'confirmed' || a.status === 'pending'
    );
    if (activeAppt?.id) {
      setSelectedApptId(activeAppt.id);
      setServiceType(activeAppt.serviceType);
      if (activeAppt.notes) setChiefComplaint(activeAppt.notes);
    } else {
      setSelectedApptId('');
    }
  }, [open, patientProfile, userProfile, todayAppointments]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const liveRisk = React.useMemo(
    () =>
      evaluateScreeningRisk({
        painScore,
        hasDrugAllergy,
        allergyDetail,
        takesAnticoagulant,
        hasUncontrolledChronic,
        isPregnant,
        hasFeverOrSwelling,
      }),
    [
      painScore,
      hasDrugAllergy,
      allergyDetail,
      takesAnticoagulant,
      hasUncontrolledChronic,
      isPregnant,
      hasFeverOrSwelling,
    ]
  );

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    if (!patientName.trim()) {
      setErrorMsg('กรุณาระบุชื่อ-นามสกุลผู้รับบริการ');
      return;
    }
    if (!consentAccepted) {
      setErrorMsg('กรุณายืนยันความยินยอมในการใช้ข้อมูลคัดกรองความปลอดภัย');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      const saved = await submitCheckinScreening({
        screeningDate: todayDate,
        hn: hn.trim() || 'NEW',
        patientName: patientName.trim(),
        phone: phone.trim(),
        pttype,
        appointmentId: selectedApptId || undefined,
        serviceType,
        chiefComplaint: chiefComplaint.trim(),
        painScore,
        hasDrugAllergy,
        allergyDetail: hasDrugAllergy ? allergyDetail.trim() : '',
        takesAnticoagulant,
        hasUncontrolledChronic,
        isPregnant,
        hasFeverOrSwelling,
      });
      setCompletedScreening(saved);
      await onSubmitted(saved);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'ไม่สามารถส่งข้อมูลเช็กอินได้ กรุณาลองใหม่'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="self-checkin-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-xl">
        <div className="sticky top-0 z-10 bg-white dark:bg-slate-900 px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <h2
              id="self-checkin-title"
              className="text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              เช็กอินหน้าห้องฟัน & แบบคัดกรองความเสี่ยงทางทันตกรรม
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างเช็กอิน"
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6">
          {!userProfile ? (
            <div className="py-8 text-center space-y-4">
              <ClipboardCheck className="w-10 h-10 text-teal-700 dark:text-teal-400 mx-auto" />
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  เข้าสู่ระบบเพื่อยืนยันตัวตนก่อนเช็กอินรับคิว
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                  ข้อมูลสุขภาพและประวัติแพ้ยาของท่านจะถูกส่งตรงถึงทันตแพทย์ประจำห้องตรวจอย่างปลอดภัย
                </p>
              </div>
              <button
                type="button"
                onClick={() => onRequireSignIn()}
                className="px-5 py-2.5 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
              >
                เข้าสู่ระบบด้วย Google เพื่อเช็กอิน
              </button>
            </div>
          ) : completedScreening ? (
            <div className="space-y-5 py-2">
              <div className="border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 rounded-xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200 font-semibold text-sm">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>ส่งข้อมูลเช็กอินและคัดกรองความเสี่ยงสำเร็จแล้ว</span>
                </div>
                <p className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                  เจ้าหน้าที่หน้าห้องฟันได้รับข้อมูลคัดกรองของท่านแล้ว และกำลังออกหมายเลขคิวเข้าห้องตรวจ ท่านสามารถติดตามสถานะคิวได้แบบเรียลไทม์ในหน้านี้
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
                  <div className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70 rounded-lg p-3">
                    <div className="text-slate-500 dark:text-slate-400">ผู้รับบริการ</div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {completedScreening.patientName} (HN {completedScreening.hn})
                    </div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70 rounded-lg p-3">
                    <div className="text-slate-500 dark:text-slate-400">ผลการประเมินความเสี่ยง</div>
                    <div
                      className={`font-semibold mt-0.5 ${
                        completedScreening.riskLevel === 'high'
                          ? 'text-rose-700 dark:text-rose-400'
                          : completedScreening.riskLevel === 'moderate'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {completedScreening.riskLevel === 'high'
                        ? 'ความเสี่ยงสูง / แจ้งเตือนทันตแพทย์'
                        : completedScreening.riskLevel === 'moderate'
                          ? 'เฝ้าระวังปานกลาง'
                          : 'ความเสี่ยงปกติ'}
                    </div>
                  </div>
                </div>
                {completedScreening.riskSummary && (
                  <div className="text-xs text-slate-700 dark:text-slate-200">
                    สรุปคัดกรอง: {completedScreening.riskSummary}
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
                >
                  กลับไปหน้าคิวและนัดหมาย
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5 text-xs">
              {errorMsg && (
                <div className="border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 px-4 py-2.5 rounded-lg flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Appointment linkage if today appointment exists */}
              {todayAppointments.length > 0 && (
                <div className="space-y-2">
                  <label className="block font-semibold text-slate-800 dark:text-slate-200">
                    เลือกนัดหมายวันนี้ (หรือเลือก Walk-in)
                  </label>
                  <select
                    value={selectedApptId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelectedApptId(id);
                      const found = todayAppointments.find((a) => a.id === id);
                      if (found) {
                        setServiceType(found.serviceType);
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Walk-in (ไม่ได้นัดล่วงหน้า)</option>
                    {todayAppointments.map((a) => (
                      <option key={a.id} value={a.id}>
                        นัด {a.timeSlot} น. — {a.serviceType}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Identity fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    เลข HN (ถ้าไม่ทราบระบุ NEW)
                  </label>
                  <input
                    type="text"
                    required
                    value={hn}
                    onChange={(e) => setHn(e.target.value)}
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
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    เบอร์โทรศัพท์ติดต่อ
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="08X-XXX-XXXX"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    สิทธิ์การรักษา
                  </label>
                  <select
                    value={pttype}
                    onChange={(e) => setPtType(e.target.value as PtTypeCode)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    {Object.entries(PTTYPE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    บริการทันตกรรมที่ต้องการรับตรวจ
                  </label>
                  <select
                    value={serviceType}
                    onChange={(e) => setServiceType(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    {DENTAL_PROCEDURE_CATALOG.map((p) => (
                      <option key={p.tmCode} value={p.procedureName}>
                        {p.procedureName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-medium text-slate-700 dark:text-slate-300">
                      ระดับความเจ็บปวดช่องปาก (VAS 0–10)
                    </label>
                    <span className="font-mono font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                      {painScore} / 10
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={10}
                    value={painScore}
                    onChange={(e) => setPainScore(Number(e.target.value))}
                    className="w-full accent-teal-700 mt-1"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 dark:text-slate-500 font-mono">
                    <span>0 ไม่ปวด</span>
                    <span>5 ปานกลาง</span>
                    <span>10 ปวดรุนแรง</span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  อาการสำคัญวันนี้ (Chief Complaint)
                </label>
                <input
                  type="text"
                  value={chiefComplaint}
                  onChange={(e) => setChiefComplaint(e.target.value)}
                  placeholder="เช่น ปวดฟันกรามล่างซ้ายมา 2 วัน, เสียวฟันเวลาดื่มน้ำเย็น"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg"
                />
              </div>

              {/* Risk Pre-screening Checklist */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 bg-slate-50 dark:bg-slate-800/40">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                    <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span>แบบคัดกรองความปลอดภัยก่อนทำหัตถการ</span>
                  </div>
                  <span
                    className={`text-[11px] font-semibold ${
                      liveRisk.riskLevel === 'high'
                        ? 'text-rose-700 dark:text-rose-400'
                        : liveRisk.riskLevel === 'moderate'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {liveRisk.riskLevel === 'high'
                      ? 'ระดับแจ้งเตือนสูง (เร่งด่วน/เฝ้าระวัง)'
                      : liveRisk.riskLevel === 'moderate'
                        ? 'ระดับเฝ้าระวังปานกลาง'
                        : 'ระดับปกติ'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex items-start gap-2 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasFeverOrSwelling}
                      onChange={(e) => setHasFeverOrSwelling(e.target.checked)}
                      className="mt-0.5 accent-rose-600"
                    />
                    <span className="text-slate-800 dark:text-slate-200">
                      มีไข้ เหงือกหรือแก้มบวม อ้าปากได้น้อย หรือกลืนลำบาก
                    </span>
                  </label>

                  <label className="flex items-start gap-2 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={takesAnticoagulant}
                      onChange={(e) => setTakesAnticoagulant(e.target.checked)}
                      className="mt-0.5 accent-rose-600"
                    />
                    <span className="text-slate-800 dark:text-slate-200">
                      รับประทานยาละลายลิ่มเลือด / ยาต้านเกล็ดเลือด (Aspirin, Warfarin)
                    </span>
                  </label>

                  <label className="flex items-start gap-2 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasDrugAllergy}
                      onChange={(e) => setHasDrugAllergy(e.target.checked)}
                      className="mt-0.5 accent-rose-600"
                    />
                    <span className="text-slate-800 dark:text-slate-200">
                      มีประวัติแพ้ยา ยาชา หรือแพ้ถุงมือยาง
                    </span>
                  </label>

                  <label className="flex items-start gap-2 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasUncontrolledChronic}
                      onChange={(e) => setHasUncontrolledChronic(e.target.checked)}
                      className="mt-0.5 accent-amber-600"
                    />
                    <span className="text-slate-800 dark:text-slate-200">
                      มีโรคความดันโลหิตสูง เบาหวาน หรือโรคหัวใจ
                    </span>
                  </label>

                  <label className="flex items-start gap-2 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={isPregnant}
                      onChange={(e) => setIsPregnant(e.target.checked)}
                      className="mt-0.5 accent-amber-600"
                    />
                    <span className="text-slate-800 dark:text-slate-200">
                      อยู่ระหว่างตั้งครรภ์ หรือสงสัยว่าตั้งครรภ์
                    </span>
                  </label>
                </div>

                {hasDrugAllergy && (
                  <div>
                    <label className="block font-medium text-rose-800 dark:text-rose-300 mb-1">
                      ระบุชื่อยาหรือสารที่แพ้
                    </label>
                    <input
                      type="text"
                      value={allergyDetail}
                      onChange={(e) => setAllergyDetail(e.target.value)}
                      placeholder="เช่น Penicillin, Amoxicillin, Lidocaine"
                      className="w-full px-3 py-2 border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-lg"
                    />
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  className="mt-0.5 accent-teal-700"
                />
                <span>
                  ข้าพเจ้ารับรองว่าข้อมูลคัดกรองข้างต้นเป็นความจริง และยินยอมให้แผนกทันตกรรม รพ.ดอนพุด ใช้เพื่อประเมินความปลอดภัยในการรักษา
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60"
                >
                  {submitting ? 'กำลังส่งข้อมูลเช็กอิน...' : 'ยืนยันเช็กอิน & ส่งผลคัดกรอง'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
