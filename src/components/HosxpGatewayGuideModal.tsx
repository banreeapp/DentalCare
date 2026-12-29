import React from 'react';
import { BookOpen, Check, Copy, Database, ShieldCheck, Terminal, X } from 'lucide-react';
import type { IntegrationServerStatus } from '../lib/lineClient';

interface HosxpGatewayGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  serverStatus: IntegrationServerStatus | null;
  onOpenSqlTemplates?: () => void;
}

type GuideTab = 'overview' | 'patient_lookup' | 'push_treatment' | 'field_mapping';

const ENV_CONFIG_SNIPPET = `# ตั้งค่าบน Server Environment (.env / Cloud Run Secrets) เท่านั้น
# ห้ามนำ Key มาใส่ในฝั่ง Frontend หรือ Client Bundle
HOSXP_API_URL=https://hosxp-gw.donphut-hosp.go.th/api/v1
HOSXP_API_KEY=<YOUR_HOSXP_BEARER_TOKEN>

# ตัวเลือกเพิ่มเติมสำหรับตรวจสอบสิทธิ์ สปสช. โดยตรง
NHSO_API_URL=https://nhso-gw.donphut-hosp.go.th/api/v1
NHSO_API_TOKEN=<YOUR_NHSO_BEARER_TOKEN>`;

const PATIENT_LOOKUP_REQUEST_PROXY = `// 1) Web App เรียกผ่าน Backend Proxy ของระบบ (แนบ Firebase ID Token)
POST /api/hosxp/sync
Authorization: Bearer <FIREBASE_ID_TOKEN>
Content-Type: application/json

{
  "action": "lookup_hn",
  "hn": "6700105"
}

// 2) Backend Proxy ส่งต่อคำขอไปยัง HOSxP API Gateway ของโรงพยาบาล
GET {HOSXP_API_URL}/patients/6700105
Authorization: Bearer <HOSXP_API_KEY>
Content-Type: application/json`;

const PATIENT_LOOKUP_RESPONSE_JSON = `{
  "patient": {
    "hn": "6700105",
    "cid": "1190400000452",
    "pname": "นาง",
    "fname": "สมศรี",
    "lname": "สุขใจ",
    "sex": "หญิง",
    "birthDate": "1982-05-14",
    "pttype": "UC",
    "pttypeName": "สิทธิหลักประกันสุขภาพแห่งชาติ (บัตรทอง)",
    "allergy": "ไม่มีประวัติแพ้ยา",
    "chronicDisease": "ความดันโลหิตสูง",
    "phone": "081-555-0192",
    "lineUserId": ""
  },
  "treatments": [
    {
      "vn": "691220091501",
      "hn": "6700105",
      "patientName": "นางสมศรี สุขใจ",
      "visitDate": "2026-12-20",
      "visitTime": "09:15",
      "toothNumber": "36",
      "surface": "O",
      "icd10": "K02.1",
      "tmCode": "2377010",
      "procedureName": "อุดฟันด้วยวัสดุสีเหมือนฟัน (Composite Resin)",
      "category": "อุดฟัน",
      "dentistName": "ทพ.ธนากร ศรีสุวรรณ",
      "pttype": "UC",
      "fee": 450,
      "clinicalNote": "อุดฟันซี่ 36 ด้านบดเคี้ยว ไม่มีอาการเสียวฟัน",
      "source": "hosxp_sync",
      "createdByUid": "hosxp_gateway"
    }
  ],
  "appointments": [
    {
      "oappId": "OAPP-6912-0018",
      "hn": "6700105",
      "patientName": "นางสมศรี สุขใจ",
      "phone": "081-555-0192",
      "pttype": "UC",
      "appointmentDate": "2026-12-30",
      "timeSlot": "09:30 - 10:30",
      "serviceType": "ขูดหินปูนและตรวจติดตาม",
      "dentistName": "ทพ.ธนากร ศรีสุวรรณ",
      "status": "confirmed",
      "lineNotified": false,
      "notes": "นัดติดตามอาการอุดฟัน 6 เดือน"
    }
  ]
}`;

const BATCH_SYNC_RESPONSE_JSON = `// GET {HOSXP_API_URL}/sync (สำหรับซิงก์ข้อมูลล่าสุดเข้าคลินิก)
{
  "syncedAt": "2026-12-29T10:30:00+07:00",
  "clinicCode": "04",
  "treatments": [
    {
      "vn": "691229084502",
      "hn": "6700214",
      "patientName": "นายวิชัย พัฒนากูล",
      "visitDate": "2026-12-29",
      "visitTime": "08:45",
      "toothNumber": "16",
      "surface": "MO",
      "icd10": "K05.1",
      "tmCode": "2330020",
      "procedureName": "ขูดหินปูนทั้งปาก (Scaling)",
      "category": "ขูดหินปูน",
      "dentistName": "ทพญ.ปิยะนุช วงศ์สุรินทร์",
      "pttype": "OFC",
      "fee": 350,
      "clinicalNote": "แนะนำการแปรงฟันและใช้ไหมขัดฟัน",
      "source": "hosxp_sync",
      "createdByUid": "hosxp_gateway"
    }
  ]
}`;

const PUSH_TREATMENT_PAYLOAD_JSON = `// 1) Web App ส่งคำขอบันทึกหัตถการผ่าน Proxy (POST /api/hosxp/sync)
{
  "action": "push_treatment",
  "payload": {
    "vn": "691229093001",
    "hn": "6700105",
    "patientName": "นางสมศรี สุขใจ",
    "visitDate": "2026-12-29",
    "visitTime": "09:30",
    "toothNumber": "46",
    "surface": "DO",
    "icd10": "K02.1",
    "tmCode": "2377010",
    "procedureName": "อุดฟันด้วยวัสดุสีเหมือนฟัน (Composite Resin)",
    "category": "อุดฟัน",
    "dentistName": "ทพ.ธนากร ศรีสุวรรณ",
    "pttype": "UC",
    "fee": 450,
    "clinicalNote": "กรอเนื้อฟันผุและอุดด้วยเรซินคอมโพสิต เรียบร้อยดี",
    "clinicCode": "04"
  }
}

// 2) Backend Proxy ส่งต่อ Body จากฟิลด์ payload ไปยัง HOSxP Gateway:
//    POST {HOSXP_API_URL}/treatments`;

const PUSH_TREATMENT_RESPONSE_JSON = `// ตัวอย่าง Response เมื่อ HOSxP Gateway บันทึกลงตาราง dtmain สำเร็จ (HTTP 200 / 201)
{
  "ok": true,
  "hosxpVn": "691229093001",
  "dtmainId": 88412,
  "clinicCode": "04",
  "message": "บันทึกหัตถการลงตาราง dtmain สำเร็จ",
  "syncedAt": "2026-12-29T09:32:10+07:00"
}`;

const PUSH_APPOINTMENT_PAYLOAD_JSON = `// 1) Web App ส่งตารางนัดหมายเข้า HOSxP (ตาราง oapp) ผ่าน Proxy: POST /api/hosxp/sync
{
  "action": "push_appointment",
  "payload": {
    "oappId": "OAPP-20261229-001",
    "hn": "6700105",
    "nextdate": "2026-12-30",
    "nexttime": "09:30 - 10:30",
    "appCause": "ขูดหินปูนและตรวจติดตาม",
    "doctor": "ทพ.ธนากร ศรีสุวรรณ",
    "note": "แจ้งเตือนผ่าน LINE OA แล้ว"
  }
}

// 2) Backend Proxy ส่งต่อไปยัง: POST {HOSXP_API_URL}/appointments
// ตัวอย่าง Response ที่แนะนำ:
{
  "ok": true,
  "oappId": "OAPP-6912-0042",
  "hn": "6700105",
  "nextdate": "2026-12-30",
  "message": "ลงทะเบียนนัดหมายใน HOSxP (oapp) สำเร็จ"
}`;

const ELIGIBILITY_PAYLOAD_JSON = `// POST {HOSXP_API_URL}/eligibility (ตรวจสอบสิทธิ์การรักษาจาก HOSxP / สปสช.)
// Request Body:
{
  "cid": "1190400000452",
  "hn": "6700105"
}

// Response JSON:
{
  "active": true,
  "pttype": "UC",
  "pttypeName": "สิทธิหลักประกันสุขภาพแห่งชาติ (บัตรทอง)",
  "subinsclName": "ท.74 บัตรทองในเขต รพ.ดอนพุด",
  "statusName": "สิทธิพร้อมใช้งาน (Active)",
  "hn": "6700105",
  "hospMainName": "โรงพยาบาลดอนพุด จ.สระบุรี",
  "hospSubName": "รพ.สต.ดอนพุด"
}`;

const ERROR_RESPONSE_JSON = `// ตัวอย่าง HTTP Error Response จาก HOSxP Gateway (400 / 401 / 404 / 500)
{
  "error": "ไม่พบเลข HN 6799999 ในฐานข้อมูลผู้ป่วย HOSxP",
  "code": "PATIENT_NOT_FOUND"
}`;

interface CodeBlockProps {
  id: string;
  title: string;
  subtitle?: string;
  code: string;
  copiedKey: string | null;
  onCopy: (key: string, text: string) => void;
}

const CodeBlock: React.FC<CodeBlockProps> = ({
  id,
  title,
  subtitle,
  code,
  copiedKey,
  onCopy,
}) => {
  const isCopied = copiedKey === id;
  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-950">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-900 border-b border-slate-800">
        <div>
          <div className="text-xs font-semibold text-slate-100">{title}</div>
          {subtitle && <div className="text-[11px] text-slate-400 mt-0.5">{subtitle}</div>}
        </div>
        <button
          type="button"
          onClick={() => onCopy(id, code)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          {isCopied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span>คัดลอกแล้ว</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>คัดลอก</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-3.5 text-[11px] font-mono text-slate-100 overflow-x-auto leading-relaxed">
        {code}
      </pre>
    </div>
  );
};

export const HosxpGatewayGuideModal: React.FC<HosxpGatewayGuideModalProps> = ({
  isOpen,
  onClose,
  serverStatus,
  onOpenSqlTemplates,
}) => {
  const [activeTab, setActiveTab] = React.useState<GuideTab>('overview');
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);
  const [copyError, setCopyError] = React.useState('');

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

  const handleCopy = async (key: string, text: string) => {
    setCopyError('');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      setCopyError('ไม่สามารถคัดลอกไปยังคลิปบอร์ดได้อัตโนมัติ กรุณาเลือกข้อความแล้วคัดลอกด้วยตนเอง');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="hosxp-guide-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-950/75 overflow-y-auto p-3 sm:p-6 flex items-start justify-center"
    >
      <div className="w-full max-w-4xl my-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="hosxp-guide-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2"
            >
              <BookOpen className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
              <span>คู่มือและคำแนะนำการเชื่อมต่อ HOSxP API Gateway</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              โรงพยาบาลดอนพุด · สถาปัตยกรรม Server Proxy, Endpoints และตัวอย่าง JSON Payload สำหรับทีม IT
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างคู่มือ"
            className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 pt-3 pb-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg">
            {(
              [
                ['overview', 'ภาพรวม & ตั้งค่า'],
                ['patient_lookup', 'JSON ดึงข้อมูลผู้ป่วย'],
                ['push_treatment', 'JSON บันทึกผลการรักษา & นัด'],
                ['field_mapping', 'แมปฟิลด์ HOSxP & Error'],
              ] as const
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                onClick={() => setActiveTab(tabId)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tabId
                    ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
            สถานะ Gateway:{' '}
            <span
              className={
                serverStatus?.hosxpGatewayConfigured
                  ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                  : 'font-semibold text-amber-700 dark:text-amber-400'
              }
            >
              {serverStatus?.hosxpGatewayConfigured ? 'ตั้งค่า HOSXP_API_URL แล้ว' : 'โหมด CSV/SQL Bridge'}
            </span>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          {copyError && (
            <div className="px-3.5 py-2.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 text-xs">
              {copyError}
            </div>
          )}

          {activeTab === 'overview' && (
            <div className="space-y-5">
              {/* 4-Step Setup Guide */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>ขั้นตอนการเชื่อมต่อระบบทันตกรรมเข้ากับฐานข้อมูล HOSxP</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-1">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      01. ติดตั้ง REST API Gateway ฝั่งโรงพยาบาล
                    </div>
                    <p className="text-slate-600 dark:text-slate-400">
                      พัฒนา Gateway Service (Node.js / PHP / Python) เชื่อมต่อ MySQL หรือ PostgreSQL ของ HOSxP โดยกรองรหัสคลินิกทันตกรรม (<span className="font-mono">clinic = &apos;04&apos;</span>)
                    </p>
                  </div>

                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-1">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      02. กำหนด Environment Variables บนเซิร์ฟเวอร์
                    </div>
                    <p className="text-slate-600 dark:text-slate-400">
                      ระบุ <span className="font-mono">HOSXP_API_URL</span> และ <span className="font-mono">HOSXP_API_KEY</span> ใน Server Secrets เพื่อเรียกผ่าน Proxy Route <span className="font-mono">/api/hosxp/sync</span>
                    </p>
                  </div>

                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-1">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      03. ระบบความปลอดภัยและ PDPA อัตโนมัติ
                    </div>
                    <p className="text-slate-600 dark:text-slate-400">
                      ทุกคำขอต้องแนบ Firebase ID Token ของเจ้าหน้าที่ Proxy จะตรวจ URL ป้องกัน Private IP และ Mask เลขบัตร 13 หลัก (<span className="font-mono">cidMasked</span>) อัตโนมัติ
                    </p>
                  </div>

                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-1">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      04. ทดสอบการเชื่อมต่อและซิงก์ข้อมูล
                    </div>
                    <p className="text-slate-600 dark:text-slate-400">
                      กดปุ่ม &ldquo;ทดสอบการเชื่อมต่อ&rdquo; เพื่อตรวจ <span className="font-mono">GET /health</span> และทดลองค้นหาด้วยเลข HN หรือซิงก์รายการรักษา
                    </p>
                  </div>
                </div>
              </div>

              {/* Environment Config */}
              <CodeBlock
                id="env-config"
                title="การตั้งค่า Environment Variables (Server-Side Only)"
                subtitle="กำหนดค่าเหล่านี้ใน Runtime Secrets ของแอปพลิเคชัน"
                code={ENV_CONFIG_SNIPPET}
                copiedKey={copiedKey}
                onCopy={handleCopy}
              />

              {/* Endpoint Matrix */}
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>รายการ Endpoints ที่ HOSxP API Gateway ต้องรองรับ</span>
                </h3>
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        <th className="py-2.5 px-3.5">Method &amp; Gateway Path</th>
                        <th className="py-2.5 px-3.5">Action ใน Proxy</th>
                        <th className="py-2.5 px-3.5">วัตถุประสงค์การทำงาน</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      <tr>
                        <td className="py-2.5 px-3.5 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          GET /health
                        </td>
                        <td className="py-2.5 px-3.5 font-mono text-teal-700 dark:text-teal-400">
                          test
                        </td>
                        <td className="py-2.5 px-3.5">ตรวจสอบสถานะ Gateway และ Latency</td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3.5 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          GET /sync
                        </td>
                        <td className="py-2.5 px-3.5 font-mono text-teal-700 dark:text-teal-400">
                          sync
                        </td>
                        <td className="py-2.5 px-3.5">
                          ดึงรายการหัตถการทันตกรรมล่าสุด (<span className="font-mono">dtmain</span>)
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3.5 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          GET /patients/:hn
                        </td>
                        <td className="py-2.5 px-3.5 font-mono text-teal-700 dark:text-teal-400">
                          lookup_hn
                        </td>
                        <td className="py-2.5 px-3.5">
                          ดึงข้อมูลผู้ป่วย สิทธิ์ ประวัติแพ้ยา และประวัติทำฟันตาม HN
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3.5 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          POST /treatments
                        </td>
                        <td className="py-2.5 px-3.5 font-mono text-teal-700 dark:text-teal-400">
                          push_treatment
                        </td>
                        <td className="py-2.5 px-3.5">
                          บันทึกผลการรักษาจากห้องตรวจเข้าตาราง <span className="font-mono">dtmain</span>
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3.5 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          POST /appointments
                        </td>
                        <td className="py-2.5 px-3.5 font-mono text-teal-700 dark:text-teal-400">
                          push_appointment
                        </td>
                        <td className="py-2.5 px-3.5">
                          ส่งตารางนัดหมายออนไลน์ลงตาราง <span className="font-mono">oapp</span>
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3.5 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          POST /eligibility
                        </td>
                        <td className="py-2.5 px-3.5 font-mono text-teal-700 dark:text-teal-400">
                          /api/eligibility/verify
                        </td>
                        <td className="py-2.5 px-3.5">
                          ตรวจสอบสิทธิ์การรักษาผู้ป่วยจาก HOSxP / สปสช.
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'patient_lookup' && (
            <div className="space-y-4">
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 bg-slate-50/70 dark:bg-slate-800/40">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  แนวทางการดึงข้อมูลผู้ป่วยจาก HOSxP ตามเลข HN
                </div>
                <p className="text-slate-600 dark:text-slate-400 mt-1">
                  เมื่อเจ้าหน้าที่ค้นหา HN หรือกดซิงก์ข้อมูล Proxy จะส่ง Authorization Header เป็น Bearer Token ไปยัง Gateway ของโรงพยาบาล และแปลงเลขบัตรประชาชน 13 หลัก (<span className="font-mono">cid</span>) เป็น <span className="font-mono">cidMasked</span> ก่อนส่งกลับมายังหน้าจอเพื่อความปลอดภัย
                </p>
              </div>

              <CodeBlock
                id="lookup-request"
                title="ตัวอย่าง Request: ค้นหาและดึงข้อมูลผู้ป่วยตาม HN"
                subtitle="เรียกผ่าน /api/hosxp/sync และส่งต่อไปยัง GET {HOSXP_API_URL}/patients/:hn"
                code={PATIENT_LOOKUP_REQUEST_PROXY}
                copiedKey={copiedKey}
                onCopy={handleCopy}
              />

              <CodeBlock
                id="lookup-response"
                title="ตัวอย่าง Response JSON: ข้อมูลผู้ป่วย ประวัติรักษา และนัดหมาย"
                subtitle="โครงสร้าง JSON ที่ HOSxP Gateway ต้องตอบกลับ (patient, treatments, appointments)"
                code={PATIENT_LOOKUP_RESPONSE_JSON}
                copiedKey={copiedKey}
                onCopy={handleCopy}
              />

              <CodeBlock
                id="sync-response"
                title="ตัวอย่าง Response JSON: ซิงก์รายการหัตถการแบบชุด (Batch Sync)"
                subtitle="ตอบกลับจาก GET {HOSXP_API_URL}/sync เมื่อกดปุ่ม ซิงก์ข้อมูลล่าสุด"
                code={BATCH_SYNC_RESPONSE_JSON}
                copiedKey={copiedKey}
                onCopy={handleCopy}
              />
            </div>
          )}

          {activeTab === 'push_treatment' && (
            <div className="space-y-4">
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 bg-slate-50/70 dark:bg-slate-800/40">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  แนวทางการส่งบันทึกผลการรักษาและใบนัดกลับเข้าฐาน HOSxP
                </div>
                <p className="text-slate-600 dark:text-slate-400 mt-1">
                  เมื่อทันตแพทย์บันทึกหัตถการหรือเจ้าหน้าที่กดส่งใบนัดเข้า HOSxP Backend Proxy จะส่งข้อมูล JSON ใน <span className="font-mono">payload</span> ไปยัง <span className="font-mono">POST /treatments</span> หรือ <span className="font-mono">POST /appointments</span> พร้อม Bearer Key
                </p>
              </div>

              <CodeBlock
                id="push-treatment-req"
                title="ตัวอย่าง Request Payload: บันทึกผลการรักษาทันตกรรม (dtmain)"
                subtitle="ส่งไปยัง POST /api/hosxp/sync (action: push_treatment) → POST {HOSXP_API_URL}/treatments"
                code={PUSH_TREATMENT_PAYLOAD_JSON}
                copiedKey={copiedKey}
                onCopy={handleCopy}
              />

              <CodeBlock
                id="push-treatment-res"
                title="ตัวอย่าง Response JSON: ยืนยันการบันทึกผลการรักษาใน HOSxP"
                code={PUSH_TREATMENT_RESPONSE_JSON}
                copiedKey={copiedKey}
                onCopy={handleCopy}
              />

              <CodeBlock
                id="push-appointment"
                title="ตัวอย่าง Request & Response: ส่งตารางนัดหมายออนไลน์เข้า HOSxP (oapp)"
                subtitle="ใช้เมื่อกดปุ่ม ส่งเข้า HOSxP ในบอร์ดนัดหมาย"
                code={PUSH_APPOINTMENT_PAYLOAD_JSON}
                copiedKey={copiedKey}
                onCopy={handleCopy}
              />

              <CodeBlock
                id="eligibility-payload"
                title="ตัวอย่าง Request & Response: ตรวจสอบสิทธิ์การรักษา (POST /eligibility)"
                subtitle="ใช้ร่วมกับหน้าต่างตรวจสอบสิทธิ์ผู้ป่วย (UC / SSS / OFC)"
                code={ELIGIBILITY_PAYLOAD_JSON}
                copiedKey={copiedKey}
                onCopy={handleCopy}
              />
            </div>
          )}

          {activeTab === 'field_mapping' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Database className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>ตารางเทียบฟิลด์ JSON กับคอลัมน์ในฐานข้อมูล HOSxP</span>
                </h3>
                {onOpenSqlTemplates && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSqlTemplates();
                    }}
                    className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
                  >
                    เปิดดูคำสั่ง SQL ตัวอย่าง →
                  </button>
                )}
              </div>

              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      <th className="py-2.5 px-3.5">JSON Field</th>
                      <th className="py-2.5 px-3.5">ตาราง.คอลัมน์ HOSxP</th>
                      <th className="py-2.5 px-3.5">รูปแบบค่า / หมายเหตุ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    <tr>
                      <td className="py-2 px-3.5 font-mono text-slate-900 dark:text-slate-100">hn</td>
                      <td className="py-2 px-3.5 font-mono">patient.hn</td>
                      <td className="py-2 px-3.5">เลขประจำตัวผู้ป่วย (ไม่เกิน 20 ตัวอักษร)</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3.5 font-mono text-slate-900 dark:text-slate-100">vn</td>
                      <td className="py-2 px-3.5 font-mono">ovst.vn / dtmain.vn</td>
                      <td className="py-2 px-3.5">รหัสการรับบริการรายครั้ง (Visit Number)</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3.5 font-mono text-slate-900 dark:text-slate-100">pttype</td>
                      <td className="py-2 px-3.5 font-mono">ovst.pttype</td>
                      <td className="py-2 px-3.5 font-mono">UC · SSS · OFC · SELF · OTHER</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3.5 font-mono text-slate-900 dark:text-slate-100">allergy</td>
                      <td className="py-2 px-3.5 font-mono">patient.drugallergy</td>
                      <td className="py-2 px-3.5">ประวัติแพ้ยาสำคัญ (แสดงเตือนในห้องตรวจ)</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3.5 font-mono text-slate-900 dark:text-slate-100">toothNumber / surface</td>
                      <td className="py-2 px-3.5 font-mono">dtmain.ttcode / dtmain.surface</td>
                      <td className="py-2 px-3.5">เลขซี่ฟันระบบ FDI (เช่น 11–48) และด้านฟัน (O, MO, DO)</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3.5 font-mono text-slate-900 dark:text-slate-100">icd10 / tmCode</td>
                      <td className="py-2 px-3.5 font-mono">dtmain.icd / dtmain.tmcode</td>
                      <td className="py-2 px-3.5">รหัสโรคทันตกรรม (เช่น K02.1) และรหัสกรมบัญชีกลาง</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3.5 font-mono text-slate-900 dark:text-slate-100">procedureName / fee</td>
                      <td className="py-2 px-3.5 font-mono">dtmain.dttx / dtmain.fee</td>
                      <td className="py-2 px-3.5">ชื่อหัตถการและค่าบริการ (หน่วยบาท, ตัวเลข)</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3.5 font-mono text-slate-900 dark:text-slate-100">dentistName</td>
                      <td className="py-2 px-3.5 font-mono">doctor.name</td>
                      <td className="py-2 px-3.5">ชื่อ-สกุลทันตแพทย์ผู้ตรวจ (เช่น ทพ.ธนากร ศรีสุวรรณ)</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3.5 font-mono text-slate-900 dark:text-slate-100">nextdate / nexttime / appCause</td>
                      <td className="py-2 px-3.5 font-mono">oapp.nextdate / nexttime / app_cause</td>
                      <td className="py-2 px-3.5">วันที่นัด (<span className="font-mono">YYYY-MM-DD</span>), ช่วงเวลา และสาเหตุการนัด</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <CodeBlock
                id="error-json"
                title="รูปแบบ JSON Error Response ที่แนะนำจาก HOSxP Gateway"
                subtitle="Proxy จะจับ HTTP status non-2xx และแสดงข้อความแจ้งเจ้าหน้าที่ทันที"
                code={ERROR_RESPONSE_JSON}
                copiedKey={copiedKey}
                onCopy={handleCopy}
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            คลินิกทันตกรรม รพ.ดอนพุด (Clinic Code 04) · Timeout มาตรฐาน 8,000 ms ต่อคำขอ
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
          >
            ปิดคู่มือ
          </button>
        </div>
      </div>
    </div>
  );
};
