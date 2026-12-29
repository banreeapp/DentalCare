import {
  DONPHUT_HOSPCODE,
  NHSO_INSTYPE_MAP,
  PTTYPE_LABELS,
  type Appointment,
  type InventoryItem,
  type InventoryTransaction,
  type PatientRecord,
  type PtTypeCode,
  type TreatmentCategory,
  type TreatmentRecord,
} from '../types/dental';

export interface ParsedHosxpImport {
  patients: Array<Omit<PatientRecord, 'createdAt' | 'updatedAt'>>;
  treatments: Array<Omit<TreatmentRecord, 'id' | 'createdAt' | 'updatedAt'>>;
  skippedRows: number;
}

function maskCidIfRaw(rawCid: string): string {
  const digits = rawCid.replace(/[\s-]/g, '').trim();
  if (/^\d{13}$/.test(digits)) {
    return `${digits[0]}-XXXX-XXXXX-${digits.slice(10, 12)}-${digits[12]}`;
  }
  return rawCid.slice(0, 25);
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function sanitizeId(raw: string, maxLen: number): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.slice(0, maxLen);
}

function normalizePtType(raw: string): PtTypeCode {
  const val = raw.trim().toUpperCase();
  if (val.includes('UC') || val.includes('บัตรทอง') || val === 'UCS' || val === '89') return 'UC';
  if (val.includes('SSS') || val.includes('ประกันสังคม') || val === '34') return 'SSS';
  if (val.includes('OFC') || val.includes('ข้าราชการ') || val.includes('เบิกจ่ายตรง')) return 'OFC';
  if (val.includes('SELF') || val.includes('ชำระเอง') || val === '10') return 'SELF';
  return 'OTHER';
}

function inferCategory(proc: string): TreatmentCategory {
  if (proc.includes('ขูดหินปูน') || proc.toLowerCase().includes('scal')) return 'ขูดหินปูน';
  if (proc.includes('อุด') || proc.toLowerCase().includes('fill')) return 'อุดฟัน';
  if (proc.includes('ถอน') || proc.includes('ผ่าฟัน') || proc.toLowerCase().includes('extract')) return 'ถอนฟัน';
  if (proc.includes('รากฟัน') || proc.toLowerCase().includes('endo')) return 'รักษารากฟัน';
  if (proc.includes('เคลือบ') || proc.includes('ฟลูออไรด์') || proc.includes('ป้องกัน')) return 'ทันตกรรมป้องกัน';
  if (proc.includes('ตรวจ')) return 'ตรวจฟัน';
  return 'อื่นๆ';
}

export function parseHosxpCsv(content: string, creatorUid: string): ParsedHosxpImport {
  const cleanContent = content.replace(/^\uFEFF/, '');
  const lines = cleanContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return { patients: [], treatments: [], skippedRows: 0 };
  }

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const headers = splitCsvLine(lines[0], delimiter).map((h) => h.toLowerCase().replace(/\s+/g, '_'));

  const patientMap = new Map<string, Omit<PatientRecord, 'createdAt' | 'updatedAt'>>();
  const treatments: Array<Omit<TreatmentRecord, 'id' | 'createdAt' | 'updatedAt'>> = [];
  let skippedRows = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delimiter);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] || '';
    });

    const hn = sanitizeId(row.hn || row.patient_hn || '', 20);
    if (!hn) {
      skippedRows++;
      continue;
    }

    const pname = (row.pname || '').slice(0, 30);
    const fullNameSplit = (row.patient_name || row.fullname || '').trim().split(/\s+/);
    const fname = (row.fname || fullNameSplit[0] || 'ไม่ระบุชื่อ').slice(0, 80);
    const lname = (row.lname || fullNameSplit.slice(1).join(' ') || '-').slice(0, 80);
    const pttype = normalizePtType(row.pttype || row.pttype_name || 'UC');
    const pttypeName = (row.pttype_name || PTTYPE_LABELS[pttype]).slice(0, 100);

    if (!patientMap.has(hn)) {
      patientMap.set(hn, {
        hn,
        cidMasked: maskCidIfRaw(row.cid_masked || row.cid || ''),
        pname,
        fname,
        lname,
        sex: row.sex === 'ชาย' || row.sex === 'หญิง' ? row.sex : 'ไม่ระบุ',
        birthDate: (row.birthday || row.birth_date || '').slice(0, 20),
        pttype,
        pttypeName,
        allergy: (row.allergy || row.drugallergy || 'ไม่มีประวัติแพ้ยา').slice(0, 250),
        chronicDisease: (row.chronic || row.chronic_disease || '').slice(0, 250),
        phone: (row.phone || row.hometel || row.mobile_phone_number || '').slice(0, 25),
        lineUserId: (row.line_user_id || '').slice(0, 64),
        ownerUid: '',
      });
    }

    const procedureName = (row.procedure_name || row.dttx || row.tm_name || '').slice(0, 160);
    if (procedureName) {
      const rawVn = row.vn || `${hn}_${(row.vstdate || '20261213').replace(/[^0-9]/g, '')}_${i}`;
      const vn = sanitizeId(rawVn, 32) || `VN_${hn}_${i}`;
      treatments.push({
        vn,
        hn,
        patientUid: '',
        patientName: `${pname}${fname} ${lname}`.trim().slice(0, 160),
        visitDate: (row.vstdate || row.visit_date || new Date().toISOString().slice(0, 10)).slice(0, 20),
        visitTime: (row.vsttime || row.visit_time || '09:00').slice(0, 20),
        toothNumber: (row.tooth || row.tooth_number || '').slice(0, 20),
        surface: (row.surface || '').slice(0, 30),
        icd10: (row.icd10 || '').slice(0, 20),
        tmCode: (row.tmcode || row.tm_code || '').slice(0, 20),
        procedureName,
        category: inferCategory(procedureName),
        dentistName: (row.doctor || row.dentist || row.dentist_name || 'ทพ.ธนากร ศรีสุวรรณ').slice(0, 120),
        pttype,
        fee: Math.max(0, Math.min(1000000, Number(row.fee || row.income || 0) || 0)),
        clinicalNote: (row.note || row.clinical_note || '').slice(0, 500),
        source: 'csv_import',
        createdByUid: creatorUid,
      });
    }
  }

  return {
    patients: Array.from(patientMap.values()),
    treatments,
    skippedRows,
  };
}

function sanitizeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function generateHosxpCsvTemplate(): string {
  const headers = [
    'hn',
    'vn',
    'pname',
    'fname',
    'lname',
    'cid_masked',
    'pttype',
    'allergy',
    'phone',
    'vstdate',
    'vsttime',
    'tooth',
    'surface',
    'icd10',
    'tm_code',
    'procedure_name',
    'doctor',
    'fee',
    'note',
  ];
  const sampleRow = [
    '6700105',
    '671213091501',
    'นาง',
    'สมศรี',
    'สุขใจ',
    '1-1904-XXXXX-45-2',
    'UC',
    'ไม่มีประวัติแพ้ยา',
    '081-555-0192',
    new Date().toISOString().slice(0, 10),
    '09:15',
    '36',
    'O',
    'K02.1',
    '2377010',
    'อุดฟันด้วยวัสดุสีเหมือนฟัน (Composite Resin)',
    'ทพ.ธนากร ศรีสุวรรณ',
    '450',
    'ผู้ป่วยให้ความร่วมมือดี นัดติดตามอาการ 6 เดือน',
  ];
  return `\uFEFF${headers.map(sanitizeCsvCell).join(',')}\n${sampleRow.map(sanitizeCsvCell).join(',')}\n`;
}

export function exportTreatmentsToCsv(treatments: TreatmentRecord[]): string {
  const headers = [
    'VN',
    'HN',
    'ชื่อผู้ป่วย',
    'วันที่รับบริการ',
    'เวลา',
    'ซี่ฟัน',
    'ด้าน',
    'ICD-10',
    'รหัสกรมบัญชีกลาง/TM',
    'หัตถการ',
    'หมวดหมู่',
    'ทันตแพทย์',
    'สิทธิ์การรักษา',
    'ค่าบริการ(บาท)',
    'หมายเหตุคลินิก',
    'แหล่งข้อมูล',
  ];

  const rows = treatments.map((t) => [
    t.vn,
    t.hn,
    t.patientName,
    t.visitDate,
    t.visitTime || '',
    t.toothNumber || '',
    t.surface || '',
    t.icd10 || '',
    t.tmCode || '',
    t.procedureName,
    t.category,
    t.dentistName,
    PTTYPE_LABELS[t.pttype] || t.pttype,
    String(t.fee ?? 0),
    t.clinicalNote || '',
    t.source,
  ]);

  const csvBody = [headers, ...rows]
    .map((cols) => cols.map(sanitizeCsvCell).join(','))
    .join('\n');

  return `\uFEFF${csvBody}\n`;
}

export function exportAppointmentsToCsv(appointments: Appointment[]): string {
  const headers = [
    'OAPP_ID',
    'HN',
    'ชื่อผู้รับบริการ',
    'เบอร์โทร',
    'สิทธิ์การรักษา',
    'วันที่นัด(nextdate)',
    'ช่วงเวลา(nexttime)',
    'บริการทันตกรรม',
    'ทันตแพทย์',
    'สถานะ',
    'แจ้งเตือนLINE',
    'หมายเหตุ',
  ];

  const rows = appointments.map((a) => [
    a.oappId || '',
    a.hn,
    a.patientName,
    a.phone || '',
    a.pttype ? PTTYPE_LABELS[a.pttype] || a.pttype : '',
    a.appointmentDate,
    a.timeSlot,
    a.serviceType,
    a.dentistName || '',
    a.status,
    a.lineNotified ? 'Y' : 'N',
    a.notes || '',
  ]);

  const csvBody = [headers, ...rows]
    .map((cols) => cols.map(sanitizeCsvCell).join(','))
    .join('\n');

  return `\uFEFF${csvBody}\n`;
}

export interface ExecutiveCsvExportInput {
  reportMode: 'daily' | 'monthly';
  periodLabel: string;
  dentistScopeLabel: string;
  preparedBy: string;
  exportedAtLabel: string;
  kpis: {
    uniquePatients: number;
    totalVisits: number;
    totalQueues: number;
    completedQueues: number;
    waitingQueues: number;
    skippedQueues: number;
    avgWaitMinutes: number;
    totalAppointments: number;
    confirmedOrCheckedInAppointments: number;
    cancelledAppointments: number;
    totalRevenue: number;
    avgFeePerVisit: number;
  };
  byPttype: Array<{
    code: string;
    label: string;
    count: number;
    sharePct: number;
    fee: number;
  }>;
  byCategory: Array<{
    category: string;
    count: number;
    sharePct: number;
    fee: number;
  }>;
  byDentist: Array<{
    name: string;
    uniqueHn: number;
    visits: number;
    sharePct: number;
    fee: number;
  }>;
  dailyBreakdown?: Array<{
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

export function exportExecutiveDailySummaryCsv(input: ExecutiveCsvExportInput): string {
  const lines: string[] = [];
  const pushRow = (cols: Array<string | number>) => {
    lines.push(cols.map(sanitizeCsvCell).join(','));
  };

  const completionPct =
    input.kpis.totalQueues > 0
      ? Math.round((input.kpis.completedQueues / input.kpis.totalQueues) * 100)
      : 0;

  pushRow(['รายงานสรุปผลการปฏิบัติงานสำหรับผู้บริหาร โรงพยาบาลดอนพุด']);
  pushRow(['หน่วยงาน', 'กลุ่มงานทันตกรรม โรงพยาบาลดอนพุด (HOSxP Clinic 04)']);
  pushRow([
    'ประเภทรายงาน',
    input.reportMode === 'daily' ? 'รายงานสรุปผลประจำวัน' : 'รายงานสรุปผลประจำเดือน',
  ]);
  pushRow(['ช่วงเวลาที่รายงาน', input.periodLabel]);
  pushRow(['ขอบเขตทันตแพทย์', input.dentistScopeLabel]);
  pushRow(['ผู้จัดทำรายงาน', input.preparedBy]);
  pushRow(['วันเวลาส่งออกข้อมูล', input.exportedAtLabel]);
  lines.push('');

  pushRow(['ส่วนที่ 1: ตัวชี้วัดหลักสำหรับผู้บริหาร (Executive KPI Summary)']);
  pushRow(['ตัวชี้วัด', 'ค่าที่วัดได้', 'หน่วย']);
  pushRow(['จำนวนผู้ป่วยเข้ารับบริการไม่ซ้ำ (HN)', input.kpis.uniquePatients, 'ราย']);
  pushRow(['จำนวนหัตถการทันตกรรมทั้งหมด', input.kpis.totalVisits, 'ครั้ง']);
  pushRow(['จำนวนคิวตรวจทั้งหมด', input.kpis.totalQueues, 'คิว']);
  pushRow(['คิวตรวจเสร็จสิ้น', input.kpis.completedQueues, 'คิว']);
  pushRow(['คิวรอตรวจ / กำลังตรวจ', input.kpis.waitingQueues, 'คิว']);
  pushRow(['คิวข้าม / ยกเลิก', input.kpis.skippedQueues, 'คิว']);
  pushRow(['อัตราการตรวจเสร็จสิ้น', `${completionPct}%`, 'ร้อยละ']);
  pushRow(['ระยะเวลารอคอยเฉลี่ย', input.kpis.avgWaitMinutes, 'นาที/คิว']);
  pushRow(['จำนวนนัดหมายออนไลน์ทั้งหมด', input.kpis.totalAppointments, 'ราย']);
  pushRow(['นัดหมายยืนยัน / เช็กอิน / มาตรวจแล้ว', input.kpis.confirmedOrCheckedInAppointments, 'ราย']);
  pushRow(['นัดหมายยกเลิก', input.kpis.cancelledAppointments, 'ราย']);
  pushRow(['มูลค่าบริการทันตกรรมรวม', input.kpis.totalRevenue, 'บาท']);
  pushRow(['มูลค่าบริการเฉลี่ยต่อหัตถการ', input.kpis.avgFeePerVisit, 'บาท/ครั้ง']);
  lines.push('');

  pushRow(['ส่วนที่ 2: สรุปยอดแยกตามสิทธิ์การรักษาพยาบาล (HOSxP pttype)']);
  pushRow(['รหัสสิทธิ์', 'ชื่อสิทธิ์การรักษา', 'จำนวนหัตถการ (ครั้ง)', 'สัดส่วน (%)', 'มูลค่าบริการรวม (บาท)']);
  for (const pt of input.byPttype) {
    pushRow([pt.code, pt.label, pt.count, `${pt.sharePct}%`, pt.fee]);
  }
  lines.push('');

  pushRow(['ส่วนที่ 3: สรุปภาระงานแยกตามประเภทหัตถการทันตกรรม']);
  pushRow(['ประเภทหัตถการ', 'จำนวน (ครั้ง)', 'สัดส่วน (%)', 'มูลค่าบริการรวม (บาท)']);
  for (const cat of input.byCategory) {
    pushRow([cat.category, cat.count, `${cat.sharePct}%`, cat.fee]);
  }
  lines.push('');

  pushRow(['ส่วนที่ 4: สรุปภาระงานรายทันตแพทย์ (Dentist Workload)']);
  pushRow(['ทันตแพทย์ผู้ตรวจ', 'ผู้ป่วยไม่ซ้ำ (HN)', 'จำนวนหัตถการ (ครั้ง)', 'สัดส่วน (%)', 'มูลค่าบริการรวม (บาท)']);
  if (input.byDentist.length === 0) {
    pushRow(['ไม่มีข้อมูลการให้บริการในช่วงเวลานี้', 0, 0, '0%', 0]);
  } else {
    for (const d of input.byDentist) {
      pushRow([d.name, d.uniqueHn, d.visits, `${d.sharePct}%`, d.fee]);
    }
  }
  lines.push('');

  if (input.reportMode === 'monthly' && input.dailyBreakdown && input.dailyBreakdown.length > 0) {
    pushRow(['ส่วนที่ 5: สรุปยอดการให้บริการรายวันตลอดเดือน']);
    pushRow([
      'วันที่ให้บริการ',
      'คิวทั้งหมด',
      'คิวเสร็จสิ้น',
      'หัตถการ (ครั้ง)',
      'ผู้ป่วยไม่ซ้ำ (HN)',
      'นัดหมายออนไลน์',
      'มูลค่าบริการ (บาท)',
    ]);
    for (const d of input.dailyBreakdown) {
      pushRow([
        d.date,
        d.queues,
        d.completedQueues,
        d.visits,
        d.uniqueHn,
        d.appointments,
        d.revenue,
      ]);
    }
    lines.push('');
  }

  pushRow([
    input.reportMode === 'monthly'
      ? 'ส่วนที่ 6: รายละเอียดรายการหัตถการทันตกรรม (HOSxP dtmain)'
      : 'ส่วนที่ 5: รายละเอียดรายการหัตถการทันตกรรม (HOSxP dtmain)',
  ]);
  pushRow([
    'วันที่รับบริการ',
    'เวลา',
    'HN',
    'VN',
    'ชื่อผู้รับบริการ',
    'สิทธิ์การรักษา',
    'ซี่ฟัน',
    'ICD-10',
    'รหัสกรมบัญชีกลาง',
    'หัตถการ',
    'หมวดหมู่',
    'ทันตแพทย์',
    'ค่าบริการ (บาท)',
  ]);
  for (const t of input.treatments) {
    pushRow([
      t.visitDate,
      t.visitTime || '-',
      t.hn,
      t.vn,
      t.patientName,
      PTTYPE_LABELS[t.pttype] || t.pttype,
      t.toothNumber || '-',
      t.icd10 || '-',
      t.tmCode || '-',
      t.procedureName,
      t.category,
      t.dentistName,
      Number(t.fee ?? 0),
    ]);
  }

  return `\uFEFF${lines.join('\n')}\n`;
}

export const HOSXP_SQL_TEMPLATES = {
  dentalTreatments: `-- ดึงข้อมูลผู้ป่วยและหัตถการทันตกรรมจาก HOSxP (patient + ovst + dtmain)
SELECT
  p.hn,
  o.vn,
  p.pname,
  p.fname,
  p.lname,
  CONCAT(LEFT(p.cid, 1), '-XXXX-XXXXX-', SUBSTRING(p.cid, 11, 2), '-', RIGHT(p.cid, 1)) AS cid_masked,
  o.pttype,
  p.drugallergy AS allergy,
  p.hometel AS phone,
  DATE_FORMAT(d.vstdate, '%Y-%m-%d') AS vstdate,
  LEFT(o.vsttime, 5) AS vsttime,
  d.ttcode AS tooth,
  d.surface,
  d.icd AS icd10,
  d.tmcode AS tm_code,
  d.dttx AS procedure_name,
  doc.name AS doctor,
  d.fee,
  d.note
FROM dtmain d
INNER JOIN ovst o ON d.vn = o.vn
INNER JOIN patient p ON o.hn = p.hn
LEFT JOIN doctor doc ON d.doctor = doc.code
WHERE d.vstdate BETWEEN CURDATE() - INTERVAL 7 DAY AND CURDATE()
ORDER BY d.vstdate DESC, o.vsttime DESC;`,
  dentalAppointments: `-- ดึงข้อมูลตารางนัดหมายทันตกรรมจาก HOSxP (oapp + patient)
SELECT
  oa.oapp_id,
  oa.hn,
  CONCAT(p.pname, p.fname, ' ', p.lname) AS patient_name,
  p.hometel AS phone,
  DATE_FORMAT(oa.nextdate, '%Y-%m-%d') AS nextdate,
  LEFT(oa.nexttime, 5) AS nexttime,
  oa.app_cause AS service_type,
  doc.name AS doctor,
  oa.note
FROM oapp oa
INNER JOIN patient p ON oa.hn = p.hn
LEFT JOIN doctor doc ON oa.doctor = doc.code
WHERE oa.nextdate >= CURDATE()
  AND oa.clinic = '04' -- รหัสคลินิกทันตกรรม รพ.ดอนพุด
ORDER BY oa.nextdate ASC, oa.nexttime ASC;`,
};

export function exportDentalInventoryToCsv(items: InventoryItem[]): string {
  const headers = [
    'รหัสวัสดุ',
    'ชื่อวัสดุและเครื่องมือ',
    'หมวดหมู่',
    'คงเหลือปัจจุบัน',
    'จุดเตือนสั่งซื้อ(Reorder)',
    'หน่วยนับ',
    'สถานะสต็อก',
    'ราคาต่อหน่วย(บาท)',
    'มูลค่าคงเหลือ(บาท)',
    'Lot_Number',
    'วันหมดอายุ',
    'จุดจัดเก็บ',
  ];

  const rows = items.map((item) => {
    const statusLabel =
      item.currentQty <= 0
        ? 'หมดสต็อก'
        : item.currentQty <= item.reorderPoint
          ? 'ใกล้หมด-ต้องสั่งซื้อ'
          : 'ปกติ';
    const unitCost = Number(item.unitCost || 0);
    return [
      item.itemCode,
      item.name,
      item.category,
      item.currentQty,
      item.reorderPoint,
      item.unit,
      statusLabel,
      unitCost,
      Math.round(item.currentQty * unitCost),
      item.lotNumber || '-',
      item.expiryDate || '-',
      item.storageLocation || '-',
    ];
  });

  const csvBody = [headers, ...rows]
    .map((cols) => cols.map(sanitizeCsvCell).join(','))
    .join('\n');

  return `\uFEFF${csvBody}\n`;
}

export function exportInventoryTransactionsToCsv(txs: InventoryTransaction[]): string {
  const headers = [
    'วันที่',
    'เวลา',
    'เลขที่อ้างอิง',
    'รหัสวัสดุ',
    'ชื่อวัสดุและเครื่องมือ',
    'ประเภทรายการ',
    'จำนวน',
    'หน่วยนับ',
    'ยอดก่อนทำรายการ',
    'ยอดหลังทำรายการ',
    'ห้องตรวจ/หน่วยงาน',
    'ผู้เบิก/ผู้รับ',
    'หมายเหตุ',
  ];

  const typeLabels: Record<InventoryTransaction['txType'], string> = {
    withdraw: 'เบิกจ่ายใช้',
    restock: 'รับเข้าคลัง',
    adjust: 'ปรับยอดตรวจนับ',
  };

  const rows = txs.map((tx) => [
    tx.txDate,
    tx.txTime || '-',
    tx.referenceDoc || '-',
    tx.itemCode,
    tx.itemName,
    typeLabels[tx.txType] || tx.txType,
    tx.quantity,
    tx.unit,
    tx.balanceBefore,
    tx.balanceAfter,
    tx.departmentRoom,
    tx.requestedBy,
    tx.note || '',
  ]);

  const csvBody = [headers, ...rows]
    .map((cols) => cols.map(sanitizeCsvCell).join(','))
    .join('\n');

  return `\uFEFF${csvBody}\n`;
}

export type FortyThreeFileName = 'DENTAL' | 'PROCEDURE_OPD' | 'SERVICE' | 'CHARGE_OPD';

export interface FortyThreeFilePreviewResult {
  fileName: FortyThreeFileName;
  description: string;
  headers: string[];
  rows: string[][];
  rawText: string;
}

function toCompactDate(isoDate: string): string {
  const cleaned = isoDate.replace(/[^0-9]/g, '');
  return cleaned.length >= 8 ? cleaned.slice(0, 8) : new Date().toISOString().slice(0, 10).replace(/-/g, '');
}

function toCompactTime(timeStr?: string): string {
  const cleaned = (timeStr || '09:00').replace(/[^0-9]/g, '');
  return cleaned.padEnd(6, '0').slice(0, 6);
}

function formatDentistProviderCode(dentistName: string): string {
  if (dentistName.includes('ธนากร')) return '109120001';
  if (dentistName.includes('ปิยะนุช')) return '109120002';
  if (dentistName.includes('กมลวรรณ')) return '109120003';
  return '109120099';
}

export function buildFortyThreeFilePreview(
  fileName: FortyThreeFileName,
  treatments: TreatmentRecord[],
  patients: PatientRecord[] = []
): FortyThreeFilePreviewResult {
  const patientMap = new Map<string, PatientRecord>();
  for (const p of patients) {
    patientMap.set(p.hn, p);
  }

  const nowStamp = `${toCompactDate(new Date().toISOString().slice(0, 10))}${new Date()
    .toTimeString()
    .slice(0, 8)
    .replace(/:/g, '')}`;

  if (fileName === 'DENTAL') {
    const headers = [
      'HOSPCODE',
      'PID',
      'SEQ',
      'DATE_SERV',
      'DENTTYPE',
      'SERVPLACE',
      'TEETH',
      'NEED_FLUORIDE',
      'NEED_SCALING',
      'NEED_SEALANT',
      'NEED_PFILLING',
      'NEED_DFILLING',
      'NEED_PEXTRACT',
      'NEED_DEXTRACT',
      'PROVIDER',
      'D_UPDATE',
      'CID',
    ];

    const rows = treatments.map((t) => {
      const pat = patientMap.get(t.hn);
      const dateServ = toCompactDate(t.visitDate);
      const tooth = t.toothNumber && t.toothNumber !== 'All' ? t.toothNumber : '';
      return [
        DONPHUT_HOSPCODE,
        t.hn,
        t.vn,
        dateServ,
        '1',
        '1',
        tooth || '00',
        t.category === 'ทันตกรรมป้องกัน' ? '1' : '2',
        t.category === 'ขูดหินปูน' ? '1' : '2',
        t.procedureName.includes('เคลือบหลุม') ? '1' : '2',
        t.category === 'อุดฟัน' ? '1' : '0',
        '0',
        t.category === 'ถอนฟัน' ? '1' : '0',
        '0',
        formatDentistProviderCode(t.dentistName),
        nowStamp,
        pat?.cidMasked || '1-XXXX-XXXXX-XX-X',
      ];
    });

    const rawText = [headers.join('|'), ...rows.map((r) => r.join('|'))].join('\n') + '\n';
    return {
      fileName,
      description: 'แฟ้ม DENTAL — ข้อมูลสภาวะทันตสุขภาพและบริการทันตกรรมระดับบุคคล (43 แฟ้ม สนย./สปสช.)',
      headers,
      rows,
      rawText,
    };
  }

  if (fileName === 'PROCEDURE_OPD') {
    const headers = [
      'HOSPCODE',
      'PID',
      'SEQ',
      'DATE_SERV',
      'CLINIC',
      'PROCEDCODE',
      'SERVPRICE',
      'PROVIDER',
      'D_UPDATE',
      'CID',
    ];

    const rows = treatments.map((t) => {
      const pat = patientMap.get(t.hn);
      return [
        DONPHUT_HOSPCODE,
        t.hn,
        t.vn,
        toCompactDate(t.visitDate),
        '00400',
        t.tmCode || '2330010',
        Number(t.fee ?? 0).toFixed(2),
        formatDentistProviderCode(t.dentistName),
        nowStamp,
        pat?.cidMasked || '1-XXXX-XXXXX-XX-X',
      ];
    });

    const rawText = [headers.join('|'), ...rows.map((r) => r.join('|'))].join('\n') + '\n';
    return {
      fileName,
      description: 'แฟ้ม PROCEDURE_OPD — รหัสหัตถการทันตกรรมผู้ป่วยนอก (ICD-10-TM / รหัสกรมบัญชีกลาง)',
      headers,
      rows,
      rawText,
    };
  }

  if (fileName === 'SERVICE') {
    const headers = [
      'HOSPCODE',
      'PID',
      'HN',
      'SEQ',
      'DATE_SERV',
      'TIME_SERV',
      'LOCATION',
      'INTIME',
      'INSTYPE',
      'MAIN',
      'CHIEFCOMP',
      'SERVPLACE',
      'PRICE',
      'PAYPRICE',
      'ACTUALPAY',
      'D_UPDATE',
      'CID',
    ];

    const rows = treatments.map((t) => {
      const pat = patientMap.get(t.hn);
      const instype = NHSO_INSTYPE_MAP[t.pttype]?.instype || '0100';
      const price = Number(t.fee ?? 0);
      const selfPay = t.pttype === 'SELF' ? price : 0;
      return [
        DONPHUT_HOSPCODE,
        t.hn,
        t.hn,
        t.vn,
        toCompactDate(t.visitDate),
        toCompactTime(t.visitTime),
        '1',
        '1',
        instype,
        DONPHUT_HOSPCODE,
        t.procedureName.slice(0, 60),
        '1',
        price.toFixed(2),
        selfPay.toFixed(2),
        selfPay.toFixed(2),
        nowStamp,
        pat?.cidMasked || '1-XXXX-XXXXX-XX-X',
      ];
    });

    const rawText = [headers.join('|'), ...rows.map((r) => r.join('|'))].join('\n') + '\n';
    return {
      fileName,
      description: 'แฟ้ม SERVICE — ข้อมูลการมารับบริการและรหัสสิทธิการรักษา (INSTYPE) ส่งเบิก สปสช.',
      headers,
      rows,
      rawText,
    };
  }

  const headers = [
    'HOSPCODE',
    'PID',
    'SEQ',
    'DATE_SERV',
    'CLINIC',
    'CHARGEITEM',
    'CHARGELIST',
    'QUANTITY',
    'INSTYPE',
    'COST',
    'PRICE',
    'PAYPRICE',
    'D_UPDATE',
    'CID',
  ];

  const rows = treatments.map((t) => {
    const pat = patientMap.get(t.hn);
    const instype = NHSO_INSTYPE_MAP[t.pttype]?.instype || '0100';
    const price = Number(t.fee ?? 0);
    const selfPay = t.pttype === 'SELF' ? price : 0;
    return [
      DONPHUT_HOSPCODE,
      t.hn,
      t.vn,
      toCompactDate(t.visitDate),
      '00400',
      '12',
      t.tmCode || '2330010',
      '1',
      instype,
      (price * 0.65).toFixed(2),
      price.toFixed(2),
      selfPay.toFixed(2),
      nowStamp,
      pat?.cidMasked || '1-XXXX-XXXXX-XX-X',
    ];
  });

  const rawText = [headers.join('|'), ...rows.map((r) => r.join('|'))].join('\n') + '\n';
  return {
    fileName,
    description: 'แฟ้ม CHARGE_OPD — รายการค่าใช้จ่ายและต้นทุนบริการผู้ป่วยนอกแยกตามรหัสสิทธิ',
    headers,
    rows,
    rawText,
  };
}

export function exportNhsoClaimSummaryCsv(
  treatments: TreatmentRecord[],
  periodLabel: string,
  preparedBy: string
): string {
  const lines: string[] = [];
  const pushRow = (cols: Array<string | number>) => {
    lines.push(cols.map(sanitizeCsvCell).join(','));
  };

  pushRow(['รายงานสรุปส่งเบิกชดเชยค่าบริการทันตกรรม (สปสช. / สปส. / กรมบัญชีกลาง)']);
  pushRow(['หน่วยบริการ', `โรงพยาบาลดอนพุด (HOSPCODE ${DONPHUT_HOSPCODE})`]);
  pushRow(['ช่วงเวลาที่ส่งเบิก', periodLabel]);
  pushRow(['ผู้จัดทำรายงาน', preparedBy]);
  lines.push('');

  pushRow(['รหัสสิทธิ 43 แฟ้ม (INSTYPE)', 'ชื่อกองทุนสิทธิ', 'จำนวนรายการ', 'มูลค่ารวม (บาท)', 'ยอดขอเบิกชดเชยประมาณการ (บาท)', 'นโยบายการเบิก']);

  const fundCodes: PtTypeCode[] = ['UC', 'SSS', 'OFC', 'SELF', 'OTHER'];
  for (const code of fundCodes) {
    const matched = treatments.filter((t) => t.pttype === code);
    const totalFee = matched.reduce((sum, t) => sum + Number(t.fee ?? 0), 0);
    const reimbursable =
      code === 'UC' || code === 'OFC'
        ? totalFee
        : code === 'SSS'
          ? Math.min(totalFee, matched.length * 900)
          : 0;
    const meta = NHSO_INSTYPE_MAP[code];
    pushRow([
      meta.instype,
      meta.fundLabel,
      matched.length,
      totalFee,
      reimbursable,
      meta.reimbursablePolicy,
    ]);
  }
  lines.push('');

  pushRow(['รายละเอียดรายการส่งเบิก (เรียงตามวันที่)']);
  pushRow([
    'HOSPCODE',
    'DATE_SERV',
    'VN/SEQ',
    'HN',
    'ผู้รับบริการ',
    'INSTYPE',
    'สิทธิ์',
    'ICD-10',
    'PROCEDCODE',
    'ซี่ฟัน',
    'หัตถการ',
    'ค่าบริการ(บาท)',
    'ความสมบูรณ์ 43 แฟ้ม',
  ]);

  for (const t of treatments) {
    const instype = NHSO_INSTYPE_MAP[t.pttype]?.instype || '0100';
    const isComplete = Boolean(t.hn && t.vn && t.icd10 && t.tmCode);
    pushRow([
      DONPHUT_HOSPCODE,
      t.visitDate,
      t.vn,
      t.hn,
      t.patientName,
      instype,
      PTTYPE_LABELS[t.pttype] || t.pttype,
      t.icd10 || '-',
      t.tmCode || '-',
      t.toothNumber || 'All',
      t.procedureName,
      Number(t.fee ?? 0),
      isComplete ? 'ผ่านเกณฑ์' : 'ขาดรหัส ICD/TM',
    ]);
  }

  return `\uFEFF${lines.join('\n')}\n`;
}



