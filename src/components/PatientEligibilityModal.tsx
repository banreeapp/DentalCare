import React from 'react';
import {
  AlertCircle,
  Building2,
  CalendarPlus,
  CheckCircle2,
  Info,
  SearchCheck,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  fetchServerIntegrationStatus,
  verifyHealthcareEligibilityApi,
  type IntegrationServerStatus,
} from '../lib/lineClient';
import {
  DENTAL_SCHEME_ENTITLEMENTS,
  type EligibilitySourcePreference,
  type EligibilityVerificationResult,
  type PtTypeCode,
  type UserProfile,
} from '../types/dental';

interface PatientEligibilityModalProps {
  open: boolean;
  onClose: () => void;
  userProfile: UserProfile | null;
  initialHn?: string;
  initialPtType?: PtTypeCode;
  busy?: boolean;
  onRequireSignIn: () => Promise<void>;
  onApplyEligibility: (
    payload: {
      pttype: PtTypeCode;
      hn?: string;
      cidMasked?: string;
      result?: EligibilityVerificationResult;
    },
    openBookingAfter: boolean
  ) => Promise<void>;
}

const CORE_SCHEMES: Array<{ code: 'UC' | 'SSS' | 'OFC'; label: string; sublabel: string }> = [
  { code: 'UC', label: 'บัตรทอง (UC)', sublabel: 'สปสช. / 30 บาท' },
  { code: 'SSS', label: 'ประกันสังคม (SSS)', sublabel: '900 บาท/ปี' },
  { code: 'OFC', label: 'ข้าราชการ (OFC)', sublabel: 'เบิกจ่ายตรงกรมบัญชีกลาง' },
];

const SOURCE_OPTIONS: Array<{ id: EligibilitySourcePreference; label: string }> = [
  { id: 'auto', label: 'อัตโนมัติ (สปสช. / HOSxP)' },
  { id: 'nhso', label: 'สปสช. (NHSO API)' },
  { id: 'hosxp', label: 'HOSxP API Gateway' },
];

export const PatientEligibilityModal: React.FC<PatientEligibilityModalProps> = ({
  open,
  onClose,
  userProfile,
  initialHn,
  initialPtType = 'UC',
  busy = false,
  onRequireSignIn,
  onApplyEligibility,
}) => {
  const [cidInput, setCidInput] = React.useState('');
  const [hnInput, setHnInput] = React.useState(initialHn && initialHn !== 'NEW' ? initialHn : '');
  const [preferredSource, setPreferredSource] = React.useState<EligibilitySourcePreference>('auto');
  const [selectedScheme, setSelectedScheme] = React.useState<PtTypeCode>(initialPtType);
  const [serverStatus, setServerStatus] = React.useState<IntegrationServerStatus | null>(null);
  const [verifying, setVerifying] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState('');
  const [result, setResult] = React.useState<EligibilityVerificationResult | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setHnInput(initialHn && initialHn !== 'NEW' ? initialHn : '');
    setSelectedScheme(initialPtType);
    setErrorMsg('');
    if (userProfile) {
      fetchServerIntegrationStatus().then(setServerStatus).catch(() => undefined);
    }
  }, [open, initialHn, initialPtType, userProfile]);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const cleanCid = cidInput.replace(/[\s-]/g, '').trim();

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (cleanCid && !/^\d{13}$/.test(cleanCid)) {
      setErrorMsg('กรุณากรอกเลขบัตรประชาชน 13 หลักให้ครบถ้วน (ตัวเลข 13 หลัก)');
      return;
    }
    if (!cleanCid && !hnInput.trim()) {
      setErrorMsg('กรุณากรอกเลขบัตรประชาชน 13 หลัก หรือเลขประจำตัวผู้ป่วย HN อย่างน้อย 1 ช่อง');
      return;
    }

    setVerifying(true);
    try {
      const res = await verifyHealthcareEligibilityApi({
        cid: cleanCid || undefined,
        hn: hnInput.trim() || undefined,
        preferredSource,
        schemeHint: selectedScheme,
      });
      setResult(res);
      setSelectedScheme(res.pttype);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถตรวจสอบสิทธิ์การรักษาได้');
    } finally {
      setVerifying(false);
    }
  };

  const activeScheme = result ? result.pttype : selectedScheme;
  const entitlement = DENTAL_SCHEME_ENTITLEMENTS[activeScheme] || DENTAL_SCHEME_ENTITLEMENTS.UC;

  const handleApply = async (openBookingAfter: boolean) => {
    await onApplyEligibility(
      {
        pttype: activeScheme,
        hn: result?.hn || (hnInput.trim() ? hnInput.trim() : undefined),
        cidMasked: result?.cidMasked,
        result: result || undefined,
      },
      openBookingAfter
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="eligibility-modal-title"
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-400 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="eligibility-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                ตรวจสอบสิทธิ์การรักษาพยาบาล (สปสช. / HOSxP)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                สิทธิบัตรทอง · ประกันสังคม · ข้าราชการ/เบิกจ่ายตรง — แผนกทันตกรรม รพ.ดอนพุด
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างตรวจสอบสิทธิ์"
            className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!userProfile ? (
          <div className="p-8 text-center space-y-4">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              กรุณาเข้าสู่ระบบด้วยบัญชี Google เพื่อยืนยันตัวตนก่อนตรวจสอบสิทธิ์การรักษาพยาบาล
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
              ระบบตรวจสอบสิทธิ์ผ่านเซิร์ฟเวอร์ Proxy ที่ปลอดภัยและปิดบังเลขบัตรประชาชน 13 หลักอัตโนมัติ
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                ปิดหน้าต่าง
              </button>
              <button
                type="button"
                onClick={onRequireSignIn}
                className="px-5 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap"
              >
                เข้าสู่ระบบด้วย Google
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
            {/* Verification Form */}
            <form onSubmit={handleVerify} className="space-y-4">
              {/* Source Gateway Selector */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-semibold text-slate-900 dark:text-slate-100">
                    ช่องทางเชื่อมต่อฐานข้อมูลสิทธิ์
                  </label>
                  {serverStatus && (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      สปสช.: {serverStatus.nhsoGatewayConfigured ? 'เชื่อมต่อ API แล้ว' : 'โหมดอ้างอิง'} ·{' '}
                      HOSxP: {serverStatus.hosxpGatewayConfigured ? 'เชื่อมต่อ Gateway แล้ว' : 'โหมดอ้างอิง'}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {SOURCE_OPTIONS.map((opt) => {
                    const active = preferredSource === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPreferredSource(opt.id)}
                        className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-600 dark:border-teal-500 text-teal-800 dark:text-teal-200'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Identity Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="eligibility-cid-input"
                    className="block font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    เลขบัตรประจำตัวประชาชน 13 หลัก
                  </label>
                  <input
                    id="eligibility-cid-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={17}
                    value={cidInput}
                    onChange={(e) => setCidInput(e.target.value)}
                    placeholder="เช่น 1100100100101"
                    className="w-full px-3 py-2.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg font-mono tabular-nums focus:outline-none focus:border-teal-600 dark:focus:border-teal-500"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    ระบบจะปิดบังเลข 13 หลักอัตโนมัติ (X-XXXX-XXXXX-XX-X) และไม่จัดเก็บเลขเต็ม
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="eligibility-hn-input"
                    className="block font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    เลขประจำตัวผู้ป่วย HN (ถ้ามี)
                  </label>
                  <input
                    id="eligibility-hn-input"
                    type="text"
                    maxLength={32}
                    value={hnInput}
                    onChange={(e) => setHnInput(e.target.value)}
                    placeholder="เช่น 6700105"
                    className="w-full px-3 py-2.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg font-mono tabular-nums focus:outline-none focus:border-teal-600 dark:focus:border-teal-500"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    ใช้ค้นหาข้อมูลสิทธิ์จากเวชระเบียน HOSxP ของ รพ.ดอนพุด
                  </p>
                </div>
              </div>

              {/* Scheme Quick Selector / Reference */}
              <div className="space-y-2">
                <label className="block font-medium text-slate-700 dark:text-slate-300">
                  เลือกดูเกณฑ์สิทธิการรักษา (หรือสิทธิ์อ้างอิงเบื้องต้น)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {CORE_SCHEMES.map((scheme) => {
                    const active = activeScheme === scheme.code;
                    return (
                      <button
                        key={scheme.code}
                        type="button"
                        onClick={() => {
                          setSelectedScheme(scheme.code);
                          if (result && !result.gatewayConnected) {
                            setResult(null);
                          }
                        }}
                        className={`text-left px-3.5 py-2.5 rounded-xl border transition-colors ${
                          active
                            ? 'bg-slate-900 dark:bg-teal-700 border-slate-900 dark:border-teal-600 text-white'
                            : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="font-semibold">{scheme.label}</div>
                        <div
                          className={`text-[11px] mt-0.5 ${
                            active ? 'text-slate-300 dark:text-teal-100' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {scheme.sublabel}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {errorMsg && (
                <div className="bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 px-3.5 py-2.5 rounded-lg flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={verifying || busy}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <SearchCheck className="w-4 h-4" />
                  <span>{verifying ? 'กำลังตรวจสอบสิทธิ์...' : 'ตรวจสอบสิทธิ์ทันที'}</span>
                </button>
              </div>
            </form>

            {/* Verification Result Status Banner */}
            {result && (
              <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-4">
                <div
                  className={`rounded-xl border p-4 space-y-2 ${
                    result.verified && result.gatewayConnected
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800'
                      : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-sm text-slate-900 dark:text-slate-100">
                      {result.verified && result.gatewayConnected ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      )}
                      <span>{result.statusLabel}</span>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {result.sourceLabel} ·{' '}
                      {new Date(result.checkedAt).toLocaleTimeString('th-TH', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      น.
                    </span>
                  </div>

                  {result.gatewayNotice && (
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      {result.gatewayNotice}
                    </p>
                  )}
                </div>

                {/* Verified Identity & Main Hospital Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
                  <div className="p-4 space-y-2 bg-slate-50/70 dark:bg-slate-800/40">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      สิทธิ์การรักษาที่ตรวจพบ / เลือกใช้
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {result.schemeName}
                    </div>
                    {result.subSchemeName && (
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        สิทธิย่อย: {result.subSchemeName}
                      </div>
                    )}
                    <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 pt-1">
                      CID: {result.cidMasked || 'ไม่ระบุ'} · HN: {result.hn || 'ผู้ป่วยใหม่/ไม่ระบุ'}
                    </div>
                  </div>

                  <div className="p-4 space-y-2 bg-white dark:bg-slate-900">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <Building2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                      <span>หน่วยบริการประจำ / สถานพยาบาลหลัก</span>
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {result.mainHospital}
                    </div>
                    {result.subHospital && (
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        หน่วยบริการปฐมภูมิ: {result.subHospital}
                      </div>
                    )}
                    <div className="text-[11px] text-teal-700 dark:text-teal-400 pt-1">
                      {result.annualLimitNote}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Dental Entitlement Breakdown Table */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    สิทธิประโยชน์ทันตกรรม: {entitlement.shortLabel}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {entitlement.summary}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] text-slate-500 dark:text-slate-400">
                      <th className="px-4 py-2.5 font-medium">รายการบริการทันตกรรม</th>
                      <th className="px-4 py-2.5 font-medium">ความคุ้มครอง</th>
                      <th className="px-4 py-2.5 font-medium">หมายเหตุ / ส่วนเกิน</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                    {entitlement.items.map((item) => (
                      <tr key={item.procedure} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                          {item.procedure}
                        </td>
                        <td className="px-4 py-2.5 text-teal-700 dark:text-teal-400 font-medium">
                          {item.coverage}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                          {item.copayNote}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
                <span className="font-semibold text-slate-800 dark:text-slate-200">เอกสารในวันรับบริการ:</span>{' '}
                {entitlement.requiredDocs}
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        {userProfile && (
          <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              ปิดหน้าต่าง
            </button>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={busy || verifying}
                onClick={() => handleApply(false)}
                className="px-4 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                บันทึกสิทธิ์ลงข้อมูลผู้ป่วย
              </button>
              <button
                type="button"
                disabled={busy || verifying}
                onClick={() => handleApply(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap shrink-0"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>ใช้สิทธิ์นี้จองคิวออนไลน์</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
