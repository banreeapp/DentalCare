import React from 'react';
import { FileSpreadsheet, Printer, X } from 'lucide-react';
import { PTTYPE_LABELS, type TreatmentRecord } from '../types/dental';

export interface ExecutiveReportPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDownloadExecutiveCsv: () => void;
  reportMode: 'daily' | 'monthly';
  selectedDate: string;
  selectedMonth: string;
  periodLabel: string;
  dentistScopeLabel: string;
  preparedByDefault: string;
  stats: {
    totalVisits: number;
    uniquePatients: number;
    totalQueues: number;
    completedQueues: number;
    waitingCount: number;
    skippedQueues: number;
    avgWait: number;
    totalAppointments: number;
    apptCompletedOrConfirmed: number;
    apptCancelled: number;
    totalRevenue: number;
    avgFeePerVisit: number;
    activeServiceDays: number;
    avgVisitsPerDay: string;
    byCategory: Array<{ category: string; count: number; sharePct: number; fee: number }>;
    byPttype: Array<{ code: string; label: string; count: number; sharePct: number; fee: number }>;
    byDentist: Array<{
      name: string;
      visits: number;
      uniqueHn: number;
      fee: number;
      sharePct: number;
    }>;
  };
  activeDailyRows: Array<{
    date: string;
    queues: number;
    completedQueues: number;
    visits: number;
    uniqueHn: number;
    appointments: number;
    revenue: number;
  }>;
  treatments: TreatmentRecord[];
}

export const ExecutiveReportPrintModal: React.FC<ExecutiveReportPrintModalProps> = ({
  isOpen,
  onClose,
  onDownloadExecutiveCsv,
  reportMode,
  selectedDate,
  selectedMonth,
  periodLabel,
  dentistScopeLabel,
  preparedByDefault,
  stats,
  activeDailyRows,
  treatments,
}) => {
  const defaultDocRef =
    reportMode === 'daily'
      ? `ทก.ดพ/${selectedDate.replace(/-/g, '')}`
      : `ทก.ดพ/${selectedMonth.replace(/-/g, '')}`;

  const [recipientTitle, setRecipientTitle] = React.useState('ผู้อำนวยการโรงพยาบาลดอนพุด');
  const [reporterName, setReporterName] = React.useState(
    preparedByDefault || 'หัวหน้ากลุ่มงานทันตกรรม'
  );
  const [documentRef, setDocumentRef] = React.useState(defaultDocRef);
  const [executiveNote, setExecutiveNote] = React.useState('');

  const [showPttypeTable, setShowPttypeTable] = React.useState(true);
  const [showCategoryTable, setShowCategoryTable] = React.useState(true);
  const [showDentistTable, setShowDentistTable] = React.useState(true);
  const [showDetailLedger, setShowDetailLedger] = React.useState(true);

  React.useEffect(() => {
    setDocumentRef(
      reportMode === 'daily'
        ? `ทก.ดพ/${selectedDate.replace(/-/g, '')}`
        : `ทก.ดพ/${selectedMonth.replace(/-/g, '')}`
    );
  }, [reportMode, selectedDate, selectedMonth]);

  React.useEffect(() => {
    if (preparedByDefault) {
      setReporterName(preparedByDefault);
    }
  }, [preparedByDefault]);

  React.useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const queueCompletionPct =
    stats.totalQueues > 0 ? Math.round((stats.completedQueues / stats.totalQueues) * 100) : 0;
  const printedTimestamp = new Date().toLocaleString('th-TH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="exec-print-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="print-sheet-wrapper fixed inset-0 z-50 bg-slate-950/75 overflow-y-auto p-3 sm:p-6 flex flex-col items-center"
    >
      {/* Modal Action & Configuration Bar (hidden on print) */}
      <div className="no-print w-full max-w-[210mm] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 mb-4 space-y-4 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h2
              id="exec-print-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              รายงานสรุปผลการปฏิบัติงานสำหรับผู้บริหาร โรงพยาบาลดอนพุด (A4)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ตรวจสอบข้อมูล ปรับข้อความเสนอผู้อำนวยการ และสั่งพิมพ์ A4 / บันทึกเป็น PDF หรือส่งออก CSV
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onDownloadExecutiveCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              ส่งออก CSV ผู้บริหาร
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4" />
              สั่งพิมพ์รายงาน A4
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่างตัวอย่างรายงาน"
              className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Editable Memo Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              เสนอ (ผู้รับรายงาน)
            </span>
            <input
              type="text"
              value={recipientTitle}
              onChange={(e) => setRecipientTitle(e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              ผู้จัดทำ / ผู้รายงาน
            </span>
            <input
              type="text"
              value={reporterName}
              onChange={(e) => setReporterName(e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              เลขที่บันทึก / อ้างอิง
            </span>
            <input
              type="text"
              value={documentRef}
              onChange={(e) => setDocumentRef(e.target.value)}
              className="w-full px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600"
            />
          </label>
        </div>

        <div className="space-y-2">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              สรุปประเด็นสำคัญ / ข้อเสนอแนะถึงผู้บริหาร (ไม่บังคับ)
            </span>
            <textarea
              rows={2}
              value={executiveNote}
              onChange={(e) => setExecutiveNote(e.target.value)}
              placeholder="เช่น ปริมาณผู้ป่วยสิทธิบัตรทองเข้ารับบริการขูดหินปูนและอุดฟันเพิ่มขึ้น เวลารอคอยอยู่ในเกณฑ์มาตรฐาน"
              className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 focus:outline-none focus:border-teal-600"
            />
          </label>

          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-700 dark:text-slate-300">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              ส่วนที่แสดงในรายงานพิมพ์:
            </span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showPttypeTable}
                onChange={(e) => setShowPttypeTable(e.target.checked)}
                className="accent-teal-700 rounded"
              />
              <span>สิทธิ์การรักษา HOSxP</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showCategoryTable}
                onChange={(e) => setShowCategoryTable(e.target.checked)}
                className="accent-teal-700 rounded"
              />
              <span>ประเภทหัตถการ</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showDentistTable}
                onChange={(e) => setShowDentistTable(e.target.checked)}
                className="accent-teal-700 rounded"
              />
              <span>ภาระงานทันตแพทย์</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showDetailLedger}
                onChange={(e) => setShowDetailLedger(e.target.checked)}
                className="accent-teal-700 rounded"
              />
              <span>
                {reportMode === 'monthly' ? 'ตารางสรุปรายวันตลอดเดือน' : 'รายการหัตถการประจำวัน'}
              </span>
            </label>
          </div>
        </div>
      </div>

      {/* Crisp Pure-White A4 Paper Sheet (always crisp black ink on white paper in Light & Dark modes) */}
      <article className="print-sheet-canvas w-full max-w-[210mm] bg-white text-slate-900 border border-slate-200 rounded-lg shadow-lg p-7 sm:p-10 space-y-5 text-xs leading-relaxed">
        {/* Official Hospital Memo Header */}
        <header className="border-b-2 border-slate-900 pb-4 space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold text-slate-600">
                บันทึกข้อความ · ส่วนราชการโรงพยาบาลดอนพุด
              </p>
              <h1 className="text-lg font-bold text-slate-900 mt-0.5">
                รายงานสรุปผลการปฏิบัติงานแผนกทันตกรรม{reportMode === 'daily' ? 'ประจำวัน' : 'ประจำเดือน'}
              </h1>
            </div>
            <div className="text-right font-mono tabular-nums text-[11px] text-slate-700">
              <div>เลขที่ {documentRef || '-'}</div>
              <div>พิมพ์เมื่อ {printedTimestamp}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 pt-2 border-t border-slate-200 text-xs">
            <div>
              <span className="font-semibold text-slate-700">ส่วนราชการ : </span>
              <span>กลุ่มงานทันตกรรม โรงพยาบาลดอนพุด จังหวัดสระบุรี</span>
            </div>
            <div>
              <span className="font-semibold text-slate-700">ช่วงเวลา : </span>
              <span className="font-medium">{periodLabel}</span>
            </div>
            <div>
              <span className="font-semibold text-slate-700">เรียน : </span>
              <span className="font-semibold">{recipientTitle || 'ผู้อำนวยการโรงพยาบาลดอนพุด'}</span>
            </div>
            <div>
              <span className="font-semibold text-slate-700">ขอบเขตข้อมูล : </span>
              <span>
                {dentistScopeLabel} · ฐานข้อมูล HOSxP (Clinic 04)
              </span>
            </div>
          </div>
        </header>

        {/* Section 1: Executive KPI Grid */}
        <section className="print-avoid-break space-y-2">
          <h2 className="text-xs font-bold text-slate-900">
            1. สรุปตัวชี้วัดผลการปฏิบัติงานหลัก (Executive KPI Summary)
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="border border-slate-300 rounded p-3">
              <div className="text-[11px] text-slate-600">ผู้รับบริการ / หัตถการ</div>
              <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900">
                {stats.uniquePatients.toLocaleString('th-TH')} ราย
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-600">
                รวม {stats.totalVisits.toLocaleString('th-TH')} หัตถการ
                {reportMode === 'monthly' ? ` · เฉลี่ย ${stats.avgVisitsPerDay}/วัน` : ''}
              </div>
            </div>

            <div className="border border-slate-300 rounded p-3">
              <div className="text-[11px] text-slate-600">ปริมาณคิวและผลตรวจ</div>
              <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900">
                {stats.totalQueues.toLocaleString('th-TH')} คิว
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-600">
                เสร็จ {stats.completedQueues} ({queueCompletionPct}%) · รอ {stats.waitingCount}
              </div>
            </div>

            <div className="border border-slate-300 rounded p-3">
              <div className="text-[11px] text-slate-600">เวลารอเฉลี่ย / นัดหมาย</div>
              <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900">
                {stats.avgWait} นาที
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-600">
                นัด {stats.totalAppointments} ราย · มาตรวจ {stats.apptCompletedOrConfirmed}
              </div>
            </div>

            <div className="border border-slate-300 rounded p-3">
              <div className="text-[11px] text-slate-600">มูลค่าบริการทันตกรรม</div>
              <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900">
                ฿{stats.totalRevenue.toLocaleString('th-TH')}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-600">
                เฉลี่ย ฿{stats.avgFeePerVisit.toLocaleString('th-TH')} / หัตถการ
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Breakdown by PtType & Treatment Category */}
        {(showPttypeTable || showCategoryTable) && (
          <section
            className={`print-avoid-break grid grid-cols-1 ${
              showPttypeTable && showCategoryTable ? 'sm:grid-cols-2' : ''
            } gap-4`}
          >
            {showPttypeTable && (
              <div className="space-y-1.5">
                <h2 className="text-xs font-bold text-slate-900">
                  2. สรุปยอดแยกตามสิทธิ์การรักษา (HOSxP pttype)
                </h2>
                <table className="w-full border-collapse border border-slate-300 text-[11px]">
                  <thead>
                    <tr className="bg-slate-100 text-slate-800 font-semibold">
                      <th className="border border-slate-300 px-2.5 py-1.5 text-left">สิทธิ์การรักษา</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">ครั้ง</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">สัดส่วน</th>
                      <th className="border border-slate-300 px-2.5 py-1.5 text-right">มูลค่า (บาท)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.byPttype.map((pt) => (
                      <tr key={pt.code}>
                        <td className="border border-slate-300 px-2.5 py-1 text-slate-800">
                          {pt.label}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {pt.count.toLocaleString('th-TH')}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {pt.sharePct}%
                        </td>
                        <td className="border border-slate-300 px-2.5 py-1 text-right font-mono tabular-nums">
                          {pt.fee.toLocaleString('th-TH')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {showCategoryTable && (
              <div className="space-y-1.5">
                <h2 className="text-xs font-bold text-slate-900">
                  {showPttypeTable ? '3.' : '2.'} สรุปภาระงานแยกตามประเภทหัตถการ
                </h2>
                <table className="w-full border-collapse border border-slate-300 text-[11px]">
                  <thead>
                    <tr className="bg-slate-100 text-slate-800 font-semibold">
                      <th className="border border-slate-300 px-2.5 py-1.5 text-left">ประเภทหัตถการ</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">ครั้ง</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">สัดส่วน</th>
                      <th className="border border-slate-300 px-2.5 py-1.5 text-right">มูลค่า (บาท)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.byCategory.map((cat) => (
                      <tr key={cat.category}>
                        <td className="border border-slate-300 px-2.5 py-1 text-slate-800">
                          {cat.category}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {cat.count.toLocaleString('th-TH')}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {cat.sharePct}%
                        </td>
                        <td className="border border-slate-300 px-2.5 py-1 text-right font-mono tabular-nums">
                          {cat.fee.toLocaleString('th-TH')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Dentist Workload Table */}
        {showDentistTable && (
          <section className="print-avoid-break space-y-1.5">
            <h2 className="text-xs font-bold text-slate-900">
              ภาระงานรายทันตแพทย์ (Dentist Workload Summary)
            </h2>
            <table className="w-full border-collapse border border-slate-300 text-[11px]">
              <thead>
                <tr className="bg-slate-100 text-slate-800 font-semibold">
                  <th className="border border-slate-300 px-2.5 py-1.5 text-center w-12">ลำดับ</th>
                  <th className="border border-slate-300 px-2.5 py-1.5 text-left">ทันตแพทย์ผู้ให้บริการ</th>
                  <th className="border border-slate-300 px-2.5 py-1.5 text-right">ผู้ป่วยไม่ซ้ำ (HN)</th>
                  <th className="border border-slate-300 px-2.5 py-1.5 text-right">จำนวนหัตถการ (ครั้ง)</th>
                  <th className="border border-slate-300 px-2.5 py-1.5 text-right">สัดส่วน</th>
                  <th className="border border-slate-300 px-2.5 py-1.5 text-right">มูลค่าบริการ (บาท)</th>
                </tr>
              </thead>
              <tbody>
                {stats.byDentist.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="border border-slate-300 px-3 py-3 text-center text-slate-500">
                      ไม่มีรายการบันทึกหัตถการในช่วงเวลาที่เลือก
                    </td>
                  </tr>
                ) : (
                  stats.byDentist.map((d, idx) => (
                    <tr key={d.name}>
                      <td className="border border-slate-300 px-2.5 py-1 text-center font-mono tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1 text-slate-900 font-medium">
                        {d.name}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1 text-right font-mono tabular-nums">
                        {d.uniqueHn.toLocaleString('th-TH')}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1 text-right font-mono tabular-nums">
                        {d.visits.toLocaleString('th-TH')}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1 text-right font-mono tabular-nums">
                        {d.sharePct}%
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1 text-right font-mono tabular-nums font-medium">
                        {d.fee.toLocaleString('th-TH')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        )}

        {/* Executive Note Box */}
        {executiveNote.trim() && (
          <section className="print-avoid-break border border-slate-300 rounded p-3 bg-slate-50 space-y-1">
            <h2 className="text-xs font-bold text-slate-900">
              ข้อสังเกตและข้อเสนอแนะเพิ่มเติมสำหรับผู้บริหาร
            </h2>
            <p className="text-[11px] text-slate-800 whitespace-pre-line">{executiveNote.trim()}</p>
          </section>
        )}

        {/* Detail Ledger */}
        {showDetailLedger && (
          <section className="space-y-1.5">
            <h2 className="text-xs font-bold text-slate-900">
              {reportMode === 'monthly'
                ? 'ตารางสรุปการให้บริการรายวันตลอดเดือน'
                : 'รายการหัตถการทันตกรรมประจำวัน (HOSxP dtmain)'}
            </h2>
            {reportMode === 'monthly' ? (
              <table className="w-full border-collapse border border-slate-300 text-[11px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 font-semibold">
                    <th className="border border-slate-300 px-2.5 py-1.5 text-left">วันที่ให้บริการ</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">คิวทั้งหมด</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">คิวเสร็จสิ้น</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">หัตถการ (ครั้ง)</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">ผู้ป่วย (HN)</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">นัดหมาย</th>
                    <th className="border border-slate-300 px-2.5 py-1.5 text-right">มูลค่าบริการ (บาท)</th>
                  </tr>
                </thead>
                <tbody>
                  {activeDailyRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="border border-slate-300 px-3 py-3 text-center text-slate-500">
                        ยังไม่มีข้อมูลการให้บริการในเดือนที่เลือก
                      </td>
                    </tr>
                  ) : (
                    activeDailyRows.map((d) => (
                      <tr key={d.date}>
                        <td className="border border-slate-300 px-2.5 py-1 font-mono tabular-nums">
                          {d.date}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {d.queues}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {d.completedQueues}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {d.visits}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {d.uniqueHn}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {d.appointments}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-1 text-right font-mono tabular-nums font-medium">
                          {d.revenue.toLocaleString('th-TH')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            ) : (
              <table className="w-full border-collapse border border-slate-300 text-[11px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 font-semibold">
                    <th className="border border-slate-300 px-2 py-1.5 text-left">เวลา</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">HN / VN</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">ผู้รับบริการ</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">สิทธิ์</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">ซี่/รหัส</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">หัตถการ</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">ทันตแพทย์</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">บาท</th>
                  </tr>
                </thead>
                <tbody>
                  {treatments.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="border border-slate-300 px-3 py-3 text-center text-slate-500">
                        ยังไม่มีรายการหัตถการทันตกรรมในวันที่เลือก
                      </td>
                    </tr>
                  ) : (
                    treatments.map((t) => (
                      <tr key={t.id || t.vn}>
                        <td className="border border-slate-300 px-2 py-1 font-mono tabular-nums whitespace-nowrap">
                          {t.visitTime || '-'}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 font-mono tabular-nums whitespace-nowrap">
                          {t.hn} / {t.vn}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-slate-900">
                          {t.patientName}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 whitespace-nowrap">
                          {PTTYPE_LABELS[t.pttype]?.split(' ')[0] || t.pttype}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 font-mono tabular-nums whitespace-nowrap">
                          {t.toothNumber || '-'} · {t.icd10 || '-'}
                        </td>
                        <td className="border border-slate-300 px-2 py-1">{t.procedureName}</td>
                        <td className="border border-slate-300 px-2 py-1 whitespace-nowrap">
                          {t.dentistName}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums font-medium">
                          {(t.fee ?? 0).toLocaleString('th-TH')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </section>
        )}

        {/* Official Two-Column Signature Block */}
        <footer className="print-avoid-break pt-6 mt-4 border-t border-slate-300 grid grid-cols-2 gap-8 text-center text-xs text-slate-800">
          <div className="space-y-1">
            <div className="pt-4">(ลงชื่อ) .................................................. ผู้รายงาน</div>
            <div>( {reporterName || 'หัวหน้ากลุ่มงานทันตกรรม'} )</div>
            <div className="text-[11px] text-slate-600">กลุ่มงานทันตกรรม โรงพยาบาลดอนพุด</div>
            <div className="text-[11px] text-slate-600">วันที่ ........ / .................... / ................</div>
          </div>

          <div className="space-y-1">
            <div className="pt-4">(ลงชื่อ) .................................................. ผู้รับทราบ</div>
            <div>( .................................................. )</div>
            <div className="text-[11px] text-slate-600">
              {recipientTitle || 'ผู้อำนวยการโรงพยาบาลดอนพุด'}
            </div>
            <div className="text-[11px] text-slate-600">วันที่ ........ / .................... / ................</div>
          </div>
        </footer>
      </article>
    </div>
  );
};
