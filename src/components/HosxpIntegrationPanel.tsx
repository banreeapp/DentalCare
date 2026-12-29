import React from 'react';
import {
  Activity,
  BookOpen,
  Check,
  Code2,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import {
  HOSXP_SQL_TEMPLATES,
  exportAppointmentsToCsv,
  type ParsedHosxpImport,
} from '../lib/hosxpCsv';
import { triggerHosxpGatewaySync, type IntegrationServerStatus } from '../lib/lineClient';
import { importHosxpBatch } from '../lib/dentalService';
import {
  PTTYPE_LABELS,
  type Appointment,
  type HosxpGatewayResponse,
  type PatientRecord,
  type TreatmentRecord,
} from '../types/dental';
import { HosxpGatewayGuideModal } from './HosxpGatewayGuideModal';

interface HosxpIntegrationPanelProps {
  serverStatus: IntegrationServerStatus | null;
  patients: PatientRecord[];
  treatments: TreatmentRecord[];
  appointments: Appointment[];
  csvPreview: ParsedHosxpImport | null;
  busyAction: boolean;
  onCsvFileUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onCommitCsvImport: () => Promise<void>;
  onCancelCsvPreview: () => void;
  onDownloadCsvTemplate: () => void;
  onExportAllTreatments: () => void;
  onReloadData: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const HosxpIntegrationPanel: React.FC<HosxpIntegrationPanelProps> = ({
  serverStatus,
  patients,
  treatments,
  appointments,
  csvPreview,
  busyAction,
  onCsvFileUpload,
  onCommitCsvImport,
  onCancelCsvPreview,
  onDownloadCsvTemplate,
  onExportAllTreatments,
  onReloadData,
  onNotify,
}) => {
  const [lookupHn, setLookupHn] = React.useState('');
  const [lookupLoading, setLookupLoading] = React.useState(false);
  const [gatewayTesting, setGatewayTesting] = React.useState(false);
  const [gatewayFeedback, setGatewayFeedback] = React.useState<HosxpGatewayResponse | null>(null);
  const [lookupLocalMatch, setLookupLocalMatch] = React.useState<{
    patient: PatientRecord | null;
    treatments: TreatmentRecord[];
    appointments: Appointment[];
    gatewayData?: HosxpGatewayResponse['data'];
    sourceNote: string;
  } | null>(null);

  const [sqlTab, setSqlTab] = React.useState<'dentalTreatments' | 'dentalAppointments'>(
    'dentalTreatments'
  );
  const [copiedSql, setCopiedSql] = React.useState(false);
  const [showSqlTemplates, setShowSqlTemplates] = React.useState(false);
  const [showGuideModal, setShowGuideModal] = React.useState(false);

  const handleTestConnection = async () => {
    setGatewayTesting(true);
    try {
      const res = await triggerHosxpGatewaySync('test');
      setGatewayFeedback(res);
    } catch (err) {
      setGatewayFeedback({
        connected: false,
        error: err instanceof Error ? err.message : 'ไม่สามารถทดสอบการเชื่อมต่อ HOSxP ได้',
      });
    } finally {
      setGatewayTesting(false);
    }
  };

  const handlePullSync = async () => {
    setGatewayTesting(true);
    try {
      const res = await triggerHosxpGatewaySync('sync');
      setGatewayFeedback(res);
      if (
        res.connected &&
        res.data &&
        (res.data.patient ||
          (Array.isArray(res.data.treatments) && res.data.treatments.length > 0))
      ) {
        const batchPatients = res.data.patient ? [res.data.patient] : [];
        const batchTxs = Array.isArray(res.data.treatments) ? res.data.treatments : [];
        if (batchPatients.length > 0 || batchTxs.length > 0) {
          await importHosxpBatch(batchPatients, batchTxs);
          await onReloadData();
          onNotify('success', 'ซิงก์ข้อมูลจาก HOSxP API Gateway เข้าสู่ระบบเรียบร้อย');
        }
      }
    } catch (err) {
      setGatewayFeedback({
        connected: false,
        error: err instanceof Error ? err.message : 'ซิงก์ข้อมูล HOSxP ไม่สำเร็จ',
      });
    } finally {
      setGatewayTesting(false);
    }
  };

  const handleLookupByHn = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanHn = lookupHn.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanHn) return;

    setLookupLoading(true);
    try {
      const apiRes = await triggerHosxpGatewaySync('lookup_hn', undefined, cleanHn);
      const localPatient = patients.find((p) => p.hn === cleanHn) || null;
      const localTxs = treatments.filter((t) => t.hn === cleanHn).slice(0, 5);
      const localAppts = appointments.filter((a) => a.hn === cleanHn).slice(0, 3);

      setLookupLocalMatch({
        patient: localPatient,
        treatments: localTxs,
        appointments: localAppts,
        gatewayData: apiRes.connected ? apiRes.data : undefined,
        sourceNote: apiRes.connected
          ? `ดึงข้อมูลล่าสุดจาก HOSxP API Gateway (${apiRes.latencyMs || 0} ms)`
          : localPatient
            ? 'พบข้อมูลในฐานข้อมูลเวชระเบียนที่ซิงก์ไว้แล้ว (โหมด CSV/SQL Bridge)'
            : apiRes.message || 'ไม่พบข้อมูล HN นี้ในระบบ — สามารถนำเข้าผ่านไฟล์ CSV จาก HOSxP ได้',
      });
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'ไม่สามารถค้นหาข้อมูลจาก HOSxP ได้'
      );
    } finally {
      setLookupLoading(false);
    }
  };

  const handleImportGatewayPatient = async () => {
    if (!lookupLocalMatch?.gatewayData) return;
    const p = lookupLocalMatch.gatewayData.patient;
    const txs = lookupLocalMatch.gatewayData.treatments || [];
    if (!p && txs.length === 0) return;

    setLookupLoading(true);
    try {
      await importHosxpBatch(p ? [p] : [], txs);
      await onReloadData();
      onNotify('success', `นำเข้าข้อมูล HN ${lookupHn.trim()} จาก HOSxP เรียบร้อยแล้ว`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'นำเข้าข้อมูลไม่สำเร็จ');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleExportAppointments = () => {
    const csv = exportAppointmentsToCsv(appointments);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `donphut-hosxp-oapp-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleCopySql = async () => {
    const sqlText = HOSXP_SQL_TEMPLATES[sqlTab];
    try {
      await navigator.clipboard.writeText(sqlText);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      onNotify('error', 'ไม่สามารถคัดลอก SQL อัตโนมัติได้');
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Database className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <span>ระบบเชื่อมต่อฐานข้อมูล HOSxP แผนกทันตกรรม</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            รองรับการเชื่อมต่อผ่าน HOSxP API Gateway, ค้นหาเวชระเบียนตาม HN และซิงก์ตาราง{' '}
            <span className="font-mono">patient · ovst · dtmain · oapp</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowGuideModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/60 whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
            คู่มือ API &amp; JSON
          </button>
          <button
            type="button"
            disabled={gatewayTesting || busyAction}
            onClick={handleTestConnection}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Activity className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
            ทดสอบการเชื่อมต่อ
          </button>
          <button
            type="button"
            disabled={gatewayTesting || busyAction}
            onClick={handlePullSync}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${gatewayTesting ? 'animate-spin' : ''}`} />
            ซิงก์ข้อมูลล่าสุด
          </button>
        </div>
      </div>

      {/* Connection Status Summary Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 rounded-lg p-3 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              HOSxP API Gateway (Server Env)
            </span>
            <button
              type="button"
              onClick={() => setShowGuideModal(true)}
              className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0"
            >
              ดูคู่มือตั้งค่า →
            </button>
          </div>
          <div className="font-semibold text-slate-900 dark:text-slate-100">
            {serverStatus?.hosxpGatewayConfigured
              ? 'ตั้งค่า HOSXP_API_URL แล้ว (พร้อมเชื่อมต่อแบบ Real-time)'
              : 'ใช้โหมดฐานข้อมูลคลินิก + CSV/SQL Bridge'}
          </div>
        </div>
        <div className="border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 rounded-lg p-3 space-y-1">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            NHSO API (สปสช. ตรวจสอบสิทธิ์)
          </div>
          <div className="font-semibold text-slate-900 dark:text-slate-100">
            {serverStatus?.nhsoGatewayConfigured
              ? 'ตั้งค่า NHSO_API_URL แล้ว'
              : 'ใช้เกณฑ์สิทธิ์อ้างอิง (ตั้งค่าเพิ่มได้ใน Server Secrets)'}
          </div>
        </div>
      </div>

      {gatewayFeedback && (
        <div
          className={`rounded-lg border p-3 text-xs ${
            gatewayFeedback.connected
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
              : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
          }`}
        >
          <div className="font-medium">
            {gatewayFeedback.message || gatewayFeedback.error}
          </div>
          {typeof gatewayFeedback.latencyMs === 'number' && (
            <div className="text-[11px] font-mono tabular-nums mt-1 opacity-80">
              Response Time: {gatewayFeedback.latencyMs} ms
            </div>
          )}
        </div>
      )}

      {/* Quick HN Lookup from HOSxP */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          ค้นหาและดึงข้อมูลผู้ป่วยจาก HOSxP ตามเลข HN
        </div>
        <form onSubmit={handleLookupByHn} className="flex flex-wrap gap-2 text-xs">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={lookupHn}
              onChange={(e) => setLookupHn(e.target.value)}
              placeholder="กรอกเลข HN เช่น 6700101"
              className="w-full pl-9 pr-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg font-mono focus:outline-none focus:border-teal-600"
            />
          </div>
          <button
            type="submit"
            disabled={lookupLoading || !lookupHn.trim()}
            className="px-4 py-2 font-medium text-white bg-slate-900 dark:bg-teal-700 rounded-lg hover:bg-slate-800 dark:hover:bg-teal-600 disabled:opacity-50 whitespace-nowrap"
          >
            {lookupLoading ? 'กำลังค้นหา...' : 'ค้นหา HN'}
          </button>
        </form>

        {lookupLocalMatch && (
          <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-2 text-xs">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {lookupLocalMatch.sourceNote}
            </div>

            {lookupLocalMatch.patient && (
              <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg p-3 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {lookupLocalMatch.patient.pname}
                    {lookupLocalMatch.patient.fname} {lookupLocalMatch.patient.lname}
                  </span>
                  <span className="font-mono text-[11px] text-teal-700 dark:text-teal-400">
                    HN {lookupLocalMatch.patient.hn} · {PTTYPE_LABELS[lookupLocalMatch.patient.pttype]}
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  แพ้ยา: {lookupLocalMatch.patient.allergy || 'ไม่มี'} · โทร:{' '}
                  {lookupLocalMatch.patient.phone || '-'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  พบประวัติรักษา {lookupLocalMatch.treatments.length} รายการล่าสุด · นัดหมาย{' '}
                  {lookupLocalMatch.appointments.length} รายการ
                </div>
              </div>
            )}

            {lookupLocalMatch.gatewayData?.patient && (
              <div className="bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-teal-900 dark:text-teal-200">
                    พบข้อมูลใหม่จาก HOSxP Gateway:{' '}
                    {lookupLocalMatch.gatewayData.patient.fname}{' '}
                    {lookupLocalMatch.gatewayData.patient.lname}
                  </div>
                  <div className="text-[11px] text-teal-700 dark:text-teal-300">
                    พร้อมอัปเดตลงเวชระเบียนและประวัติการรักษาในระบบคิวออนไลน์
                  </div>
                </div>
                <button
                  type="button"
                  disabled={lookupLoading}
                  onClick={handleImportGatewayPatient}
                  className="px-3.5 py-1.5 font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap"
                >
                  นำเข้าสู่ระบบคลินิก
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* CSV / Excel Import & Export Tools */}
      <div className="space-y-3">
        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          นำเข้า-ส่งออกชุดข้อมูล HOSxP (CSV / Excel)
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 cursor-pointer whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" />
            นำเข้าไฟล์ HOSxP CSV
            <input
              type="file"
              accept=".csv,.tsv,.txt"
              onChange={onCsvFileUpload}
              className="hidden"
            />
          </label>
          <button
            type="button"
            onClick={onDownloadCsvTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            เทมเพลต CSV (dtmain)
          </button>
          <button
            type="button"
            onClick={onExportAllTreatments}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            ส่งออกหัตถการ (dtmain)
          </button>
          <button
            type="button"
            onClick={handleExportAppointments}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
            ส่งออกใบนัด (oapp)
          </button>
        </div>

        {csvPreview && (
          <div className="border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 rounded-lg p-4 space-y-3 text-xs">
            <div className="font-semibold text-teal-900 dark:text-teal-200">
              ตรวจสอบไฟล์พร้อมนำเข้า: พบผู้ป่วย {csvPreview.patients.length} ราย และหัตถการ{' '}
              {csvPreview.treatments.length} รายการ (ข้าม {csvPreview.skippedRows} แถว)
            </div>
            {csvPreview.treatments.length > 0 && (
              <div className="overflow-x-auto bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 rounded-lg">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-1.5 px-3">HN</th>
                      <th className="py-1.5 px-3">ชื่อ-นามสกุล</th>
                      <th className="py-1.5 px-3">วันที่</th>
                      <th className="py-1.5 px-3">หัตถการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {csvPreview.treatments.slice(0, 4).map((t, idx) => (
                      <tr key={`${t.vn}_${idx}`}>
                        <td className="py-1.5 px-3 font-mono">{t.hn}</td>
                        <td className="py-1.5 px-3">{t.patientName}</td>
                        <td className="py-1.5 px-3 font-mono">{t.visitDate}</td>
                        <td className="py-1.5 px-3">{t.procedureName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busyAction}
                onClick={onCommitCsvImport}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
              >
                ยืนยันนำเข้าสู่ฐานข้อมูล
              </button>
              <button
                type="button"
                onClick={onCancelCsvPreview}
                className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300"
              >
                ยกเลิก
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Collapsible SQL Query Reference for Hospital IT */}
      <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
        <button
          type="button"
          onClick={() => setShowSqlTemplates((prev) => !prev)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
        >
          <Code2 className="w-3.5 h-3.5" />
          <span>
            {showSqlTemplates
              ? 'ซ่อนชุดคำสั่ง SQL สำหรับดึงข้อมูลจากฐาน HOSxP (IT รพ.ดอนพุด)'
              : 'ดูชุดคำสั่ง SQL มาตรฐานสำหรับเชื่อมต่อฐานข้อมูล HOSxP (MySQL / PostgreSQL)'}
          </span>
        </button>

        {showSqlTemplates && (
          <div className="mt-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setSqlTab('dentalTreatments')}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap ${
                    sqlTab === 'dentalTreatments'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  dtmain + ovst + patient
                </button>
                <button
                  type="button"
                  onClick={() => setSqlTab('dentalAppointments')}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap ${
                    sqlTab === 'dentalAppointments'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  oapp (ตารางนัดหมาย)
                </button>
              </div>

              <button
                type="button"
                onClick={handleCopySql}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                {copiedSql ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>คัดลอกแล้ว</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>คัดลอก SQL</span>
                  </>
                )}
              </button>
            </div>

            <pre className="p-3 bg-slate-950 text-slate-100 rounded-lg text-[11px] font-mono overflow-x-auto leading-relaxed">
              {HOSXP_SQL_TEMPLATES[sqlTab]}
            </pre>
          </div>
        )}
      </div>

      <HosxpGatewayGuideModal
        isOpen={showGuideModal}
        onClose={() => setShowGuideModal(false)}
        serverStatus={serverStatus}
        onOpenSqlTemplates={() => setShowSqlTemplates(true)}
      />
    </div>
  );
};
