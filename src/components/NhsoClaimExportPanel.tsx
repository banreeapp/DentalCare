import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCode2,
  FileSpreadsheet,
  ShieldCheck,
} from 'lucide-react';
import {
  DONPHUT_HOSPCODE,
  NHSO_INSTYPE_MAP,
  type PatientRecord,
  type PtTypeCode,
  type TreatmentRecord,
} from '../types/dental';
import {
  buildFortyThreeFilePreview,
  exportNhsoClaimSummaryCsv,
  type FortyThreeFileName,
} from '../lib/hosxpCsv';

interface NhsoClaimExportPanelProps {
  treatments: TreatmentRecord[];
  patients: PatientRecord[];
  periodLabel: string;
  periodFileSlug: string;
  preparedBy: string;
}

const FORTY_THREE_FILES: Array<{ key: FortyThreeFileName; label: string }> = [
  { key: 'DENTAL', label: 'DENTAL.txt' },
  { key: 'PROCEDURE_OPD', label: 'PROCEDURE_OPD.txt' },
  { key: 'SERVICE', label: 'SERVICE.txt' },
  { key: 'CHARGE_OPD', label: 'CHARGE_OPD.txt' },
];

export const NhsoClaimExportPanel: React.FC<NhsoClaimExportPanelProps> = ({
  treatments,
  patients,
  periodLabel,
  periodFileSlug,
  preparedBy,
}) => {
  const [activeFile, setActiveFile] = React.useState<FortyThreeFileName>('DENTAL');
  const [viewFormat, setViewFormat] = React.useState<'table' | 'raw'>('table');

  const fundSummary = React.useMemo(() => {
    const codes: PtTypeCode[] = ['UC', 'SSS', 'OFC', 'SELF', 'OTHER'];
    return codes.map((code) => {
      const matched = treatments.filter((t) => t.pttype === code);
      const totalFee = matched.reduce((sum, t) => sum + Number(t.fee ?? 0), 0);
      const claimable =
        code === 'UC' || code === 'OFC'
          ? totalFee
          : code === 'SSS'
            ? Math.min(totalFee, matched.length * 900)
            : 0;
      return {
        code,
        ...NHSO_INSTYPE_MAP[code],
        count: matched.length,
        totalFee,
        claimable,
      };
    });
  }, [treatments]);

  const auditStats = React.useMemo(() => {
    const missingItems: Array<{ vn: string; hn: string; patientName: string; issue: string }> = [];
    for (const t of treatments) {
      const issues: string[] = [];
      if (!t.icd10) issues.push('ขาดรหัส ICD-10');
      if (!t.tmCode) issues.push('ขาดรหัสหัตถการ TM/PROCEDCODE');
      if (
        (t.category === 'อุดฟัน' || t.category === 'ถอนฟัน' || t.category === 'รักษารากฟัน') &&
        (!t.toothNumber || t.toothNumber === 'All')
      ) {
        issues.push('ไม่ระบุซี่ฟัน (TEETH)');
      }
      if (issues.length > 0) {
        missingItems.push({
          vn: t.vn,
          hn: t.hn,
          patientName: t.patientName,
          issue: issues.join(', '),
        });
      }
    }
    const passedCount = treatments.length - missingItems.length;
    const passRate = treatments.length > 0 ? Math.round((passedCount / treatments.length) * 100) : 100;
    const totalBilled = fundSummary.reduce((s, f) => s + f.totalFee, 0);
    const totalClaimable = fundSummary.reduce((s, f) => s + f.claimable, 0);
    return {
      totalRecords: treatments.length,
      passedCount,
      passRate,
      missingItems,
      totalBilled,
      totalClaimable,
    };
  }, [treatments, fundSummary]);

  const previewData = React.useMemo(
    () => buildFortyThreeFilePreview(activeFile, treatments, patients),
    [activeFile, treatments, patients]
  );

  const downloadTextFile = (filename: string, content: string, mime = 'text/plain;charset=utf-8;') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadClaimCsv = () => {
    const csv = exportNhsoClaimSummaryCsv(treatments, periodLabel, preparedBy);
    downloadTextFile(
      `donphut-nhso-claim-${periodFileSlug}.csv`,
      csv,
      'text/csv;charset=utf-8;'
    );
  };

  const handleDownloadActive43File = () => {
    downloadTextFile(
      `${activeFile}_${DONPHUT_HOSPCODE}_${periodFileSlug}.txt`,
      previewData.rawText
    );
  };

  const handleDownloadAll43Files = () => {
    for (const f of FORTY_THREE_FILES) {
      const built = buildFortyThreeFilePreview(f.key, treatments, patients);
      downloadTextFile(`${f.key}_${DONPHUT_HOSPCODE}_${periodFileSlug}.txt`, built.rawText);
    }
  };

  return (
    <div className="space-y-6">
      {/* Claim KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">รายการส่งเบิกทั้งหมด</div>
          <div className="text-2xl font-semibold font-mono text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
            {auditStats.totalRecords.toLocaleString('th-TH')}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            รหัสหน่วยบริการ {DONPHUT_HOSPCODE}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">มูลค่าบริการทันตกรรมรวม</div>
          <div className="text-2xl font-semibold font-mono text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
            {auditStats.totalBilled.toLocaleString('th-TH')}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">บาท</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">ขอเบิกชดเชยประมาณการ</div>
          <div className="text-2xl font-semibold font-mono text-teal-700 dark:text-teal-400 mt-1 tabular-nums">
            {auditStats.totalClaimable.toLocaleString('th-TH')}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            บัตรทอง · ประกันสังคม · ข้าราชการ
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">ความสมบูรณ์ 43 แฟ้ม</div>
          <div
            className={`text-2xl font-semibold font-mono mt-1 tabular-nums ${
              auditStats.passRate >= 95
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            {auditStats.passRate}%
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            ผ่านเกณฑ์ {auditStats.passedCount}/{auditStats.totalRecords} รายการ
          </div>
        </div>
      </div>

      {/* Data Completeness Audit Notice */}
      {treatments.length > 0 && (
        <div
          className={`rounded-xl border px-5 py-4 text-xs space-y-2 ${
            auditStats.missingItems.length === 0
              ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
              : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {auditStats.missingItems.length === 0 ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  ตรวจสอบความสมบูรณ์ข้อมูล 43 แฟ้มผ่าน 100% — พร้อมส่งออกแฟ้ม DENTAL / PROCEDURE_OPD / SERVICE / CHARGE_OPD
                </span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  พบ {auditStats.missingItems.length} รายการที่ข้อมูลยังไม่ครบตามเกณฑ์ตรวจสอบ สปสช.
                </span>
              </>
            )}
          </div>
          {auditStats.missingItems.length > 0 && (
            <div className="space-y-1 text-[11px]">
              {auditStats.missingItems.slice(0, 4).map((m) => (
                <div key={m.vn} className="font-mono">
                  HN {m.hn} ({m.vn}) — {m.patientName}: {m.issue}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Fund Claim Breakdown Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                สรุปยอดส่งเบิกชดเชยแยกตามกองทุนสิทธิ (NHSO / SSS / OFC)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                ช่วงเวลา: {periodLabel} · อ้างอิงรหัส INSTYPE ตามมาตรฐาน 43 แฟ้ม
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadClaimCsv}
            disabled={treatments.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            ส่งออกสรุปส่งเบิก สปสช. (CSV)
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-2.5 px-4">INSTYPE</th>
                <th className="py-2.5 px-4">กองทุน / สิทธิการรักษา</th>
                <th className="py-2.5 px-4 text-right">จำนวน (ครั้ง)</th>
                <th className="py-2.5 px-4 text-right">ค่าบริการรวม (บาท)</th>
                <th className="py-2.5 px-4 text-right">เบิกชดเชยประมาณการ (บาท)</th>
                <th className="py-2.5 px-4">เงื่อนไขการเบิกจ่าย</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {fundSummary.map((row) => (
                <tr key={row.code} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="py-2.5 px-4 font-mono font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                    {row.instype}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                    {row.fundLabel}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {row.count.toLocaleString('th-TH')}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {row.totalFee.toLocaleString('th-TH')}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                    {row.claimable.toLocaleString('th-TH')}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                    {row.reimbursablePolicy}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 43-File Standard Interactive Preview & Export */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  ตัวอย่างโครงสร้างส่งออก 43 แฟ้มมาตรฐาน สนย./สปสช. (Pipe-Delimited)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {previewData.description}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadActive43File}
                disabled={treatments.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                ดาวน์โหลด {activeFile}.txt
              </button>
              <button
                type="button"
                onClick={handleDownloadAll43Files}
                disabled={treatments.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                ส่งออกครบ 4 แฟ้ม (.txt)
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg overflow-x-auto">
              {FORTY_THREE_FILES.map((file) => (
                <button
                  key={file.key}
                  type="button"
                  onClick={() => setActiveFile(file.key)}
                  className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    activeFile === file.key
                      ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {file.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => setViewFormat('table')}
                className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  viewFormat === 'table'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                มุมมองตาราง
              </button>
              <button
                type="button"
                onClick={() => setViewFormat('raw')}
                className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  viewFormat === 'raw'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                ข้อความดิบ (Pipe |)
              </button>
            </div>
          </div>
        </div>

        {treatments.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            ยังไม่มีข้อมูลรายการรักษาในช่วงเวลาที่เลือกสำหรับสร้างตัวอย่าง 43 แฟ้ม
          </div>
        ) : viewFormat === 'raw' ? (
          <div className="p-4 bg-slate-950 text-slate-100 overflow-x-auto">
            <pre className="text-[11px] font-mono leading-relaxed whitespace-pre">
              {previewData.rawText}
            </pre>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300">
                  {previewData.headers.map((h) => (
                    <th key={h} className="py-2.5 px-3 whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-[11px] font-mono">
                {previewData.rows.slice(0, 25).map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className="py-2 px-3 text-slate-800 dark:text-slate-200 tabular-nums whitespace-nowrap"
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
