export type UserRole = 'admin' | 'dentist' | 'staff' | 'patient';

export type PtTypeCode = 'UC' | 'SSS' | 'OFC' | 'SELF' | 'OTHER';

export type TreatmentCategory =
  | 'ตรวจฟัน'
  | 'ขูดหินปูน'
  | 'อุดฟัน'
  | 'ถอนฟัน'
  | 'รักษารากฟัน'
  | 'ทันตกรรมป้องกัน'
  | 'อื่นๆ';

export type AppointmentStatus = 'pending' | 'confirmed' | 'checked_in' | 'completed' | 'cancelled';

export type QueueStatus = 'waiting' | 'calling' | 'in_treatment' | 'completed' | 'skipped';

export type QueuePriority = 'normal' | 'urgent' | 'elderly';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  linkedHn?: string;
  lineUserId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PatientRecord {
  hn: string;
  cidMasked?: string;
  pname?: string;
  fname: string;
  lname: string;
  sex?: 'ชาย' | 'หญิง' | 'ไม่ระบุ';
  birthDate?: string;
  pttype: PtTypeCode;
  pttypeName: string;
  allergy?: string;
  chronicDisease?: string;
  phone?: string;
  lineUserId?: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TreatmentRecord {
  id?: string;
  vn: string;
  hn: string;
  patientUid?: string;
  patientName: string;
  visitDate: string;
  visitTime?: string;
  toothNumber?: string;
  surface?: string;
  icd10?: string;
  tmCode?: string;
  procedureName: string;
  category: TreatmentCategory;
  dentistName: string;
  pttype: PtTypeCode;
  fee?: number;
  clinicalNote?: string;
  source: 'hosxp_sync' | 'csv_import' | 'clinic_entry';
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Appointment {
  id?: string;
  oappId?: string;
  hn: string;
  patientName: string;
  phone?: string;
  pttype?: PtTypeCode;
  appointmentDate: string;
  timeSlot: string;
  serviceType: string;
  dentistName?: string;
  status: AppointmentStatus;
  lineNotified: boolean;
  notes?: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QueueItem {
  id?: string;
  queueNumber: string;
  queueDate: string;
  hn: string;
  patientName: string;
  patientUid?: string;
  pttype?: PtTypeCode;
  serviceType: string;
  roomNumber: string;
  dentistName?: string;
  priority: QueuePriority;
  status: QueueStatus;
  lineUserId?: string;
  lineNotified: boolean;
  waitMinutes?: number;
  riskLevel?: ScreeningRiskLevel;
  medicalAlert?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicQueueBoardItem {
  id?: string;
  queueNumber: string;
  queueDate: string;
  displayName: string;
  serviceType: string;
  roomNumber: string;
  dentistName?: string;
  priority: QueuePriority;
  status: QueueStatus;
  updatedAt?: unknown;
}

export interface LineNotificationLog {
  id?: string;
  hn: string;
  recipientName: string;
  type: 'appointment_confirm' | 'queue_reminder' | 'queue_calling' | 'custom';
  deliveryMode: 'line_api' | 'preview_simulation';
  status: 'sent' | 'failed' | 'simulated';
  messageSummary: string;
  flexPreviewTitle?: string;
  sentByUid: string;
  createdAt?: unknown;
}

export interface IntegrationSetting {
  lineOaName: string;
  lineOaId?: string;
  hosxpGatewayHost?: string;
  autoNotifyBeforeQueues: number;
  workingHours: string;
  updatedByUid: string;
  updatedAt?: unknown;
}

export const PTTYPE_LABELS: Record<PtTypeCode, string> = {
  UC: 'บัตรทอง (UC)',
  SSS: 'ประกันสังคม (SSS)',
  OFC: 'ข้าราชการ/เบิกจ่ายตรง (OFC)',
  SELF: 'ชำระเงินเอง',
  OTHER: 'สิทธิอื่นๆ',
};

export const DENTAL_PROCEDURE_CATALOG: Array<{
  tmCode: string;
  icd10: string;
  procedureName: string;
  category: TreatmentCategory;
  defaultFee: number;
}> = [
  { tmCode: '2330010', icd10: 'Z01.2', procedureName: 'ตรวจสุขภาพช่องปากและวางแผนการรักษา', category: 'ตรวจฟัน', defaultFee: 100 },
  { tmCode: '2330020', icd10: 'K05.1', procedureName: 'ขูดหินปูนทั้งปาก (Scaling)', category: 'ขูดหินปูน', defaultFee: 350 },
  { tmCode: '2377010', icd10: 'K02.1', procedureName: 'อุดฟันด้วยวัสดุสีเหมือนฟัน (Composite Resin)', category: 'อุดฟัน', defaultFee: 450 },
  { tmCode: '2377020', icd10: 'K02.1', procedureName: 'อุดฟันอมัลกัม (Amalgam Filling)', category: 'อุดฟัน', defaultFee: 300 },
  { tmCode: '2378010', icd10: 'K04.7', procedureName: 'ถอนฟันแท้ (Simple Extraction)', category: 'ถอนฟัน', defaultFee: 300 },
  { tmCode: '2378020', icd10: 'K01.1', procedureName: 'ผ่าฟันคุด (Surgical Removal of Impacted Tooth)', category: 'ถอนฟัน', defaultFee: 1200 },
  { tmCode: '2379010', icd10: 'K04.0', procedureName: 'รักษารากฟัน (Endodontic Treatment)', category: 'รักษารากฟัน', defaultFee: 1500 },
  { tmCode: '2330110', icd10: 'Z29.8', procedureName: 'เคลือบหลุมร่องฟัน / เคลือบฟลูออไรด์', category: 'ทันตกรรมป้องกัน', defaultFee: 200 },
];

export const DENTIST_ROSTER = [
  'ทพ.ธนากร ศรีสุวรรณ',
  'ทพญ.ปิยะนุช วงศ์สุรินทร์',
  'ทพญ.กมลวรรณ จันทร์เพ็ญ',
];

export const DENTAL_ROOMS = ['ห้องตรวจ 1', 'ห้องตรวจ 2', 'ห้องหัตถการ 3'];

export const TIME_SLOTS = [
  '08:30 - 09:30',
  '09:30 - 10:30',
  '10:30 - 11:30',
  '13:00 - 14:00',
  '14:00 - 15:00',
  '15:00 - 16:00',
];

export const MAX_APPOINTMENTS_PER_SLOT = 3;

export const SLOT_PERIODS: Record<string, { session: 'เช้า' | 'บ่าย'; maxCapacity: number }> = {
  '08:30 - 09:30': { session: 'เช้า', maxCapacity: MAX_APPOINTMENTS_PER_SLOT },
  '09:30 - 10:30': { session: 'เช้า', maxCapacity: MAX_APPOINTMENTS_PER_SLOT },
  '10:30 - 11:30': { session: 'เช้า', maxCapacity: MAX_APPOINTMENTS_PER_SLOT },
  '13:00 - 14:00': { session: 'บ่าย', maxCapacity: MAX_APPOINTMENTS_PER_SLOT },
  '14:00 - 15:00': { session: 'บ่าย', maxCapacity: MAX_APPOINTMENTS_PER_SLOT },
  '15:00 - 16:00': { session: 'บ่าย', maxCapacity: MAX_APPOINTMENTS_PER_SLOT },
};

export type HosxpSyncAction =
  | 'test'
  | 'sync'
  | 'lookup_hn'
  | 'push_treatment'
  | 'push_appointment';

export interface HosxpGatewayResponse {
  connected: boolean;
  mode?: string;
  latencyMs?: number;
  message?: string;
  error?: string;
  data?: {
    patient?: Omit<PatientRecord, 'createdAt' | 'updatedAt'>;
    treatments?: Array<Omit<TreatmentRecord, 'id' | 'createdAt' | 'updatedAt'>>;
    appointments?: Array<Omit<Appointment, 'id' | 'ownerUid' | 'createdAt' | 'updatedAt'>>;
    raw?: unknown;
  };
}

export type EligibilitySourcePreference = 'auto' | 'nhso' | 'hosxp';

export type EligibilitySourceMode = 'nhso_api' | 'hosxp_api' | 'clinic_reference';

export interface DentalBenefitItem {
  procedure: string;
  coverage: string;
  copayNote: string;
}

export interface DentalSchemeEntitlement {
  code: PtTypeCode;
  title: string;
  shortLabel: string;
  mainUnitLabel: string;
  summary: string;
  annualLimitNote: string;
  requiredDocs: string;
  items: DentalBenefitItem[];
}

export interface EligibilityVerificationResult {
  verified: boolean;
  gatewayConnected: boolean;
  sourceMode: EligibilitySourceMode;
  sourceLabel: string;
  pttype: PtTypeCode;
  schemeName: string;
  subSchemeName?: string;
  statusLabel: string;
  cidMasked?: string;
  cidChecksumValid?: boolean;
  hn?: string;
  mainHospital: string;
  subHospital?: string;
  dentalCoverageSummary: string;
  annualLimitNote: string;
  benefitItems: DentalBenefitItem[];
  requiredDocs: string;
  gatewayNotice?: string;
  checkedAt: string;
}

export const DENTAL_SCHEME_ENTITLEMENTS: Record<PtTypeCode, DentalSchemeEntitlement> = {
  UC: {
    code: 'UC',
    title: 'สิทธิหลักประกันสุขภาพแห่งชาติ (บัตรทอง / 30 บาท)',
    shortLabel: 'บัตรทอง (UC)',
    mainUnitLabel: 'โรงพยาบาลดอนพุด (หน่วยบริการประจำตามสิทธิ)',
    summary:
      'คุ้มครองบริการทันตกรรมพื้นฐานและทันตกรรมป้องกันที่โรงพยาบาลตามสิทธิหรือหน่วยบริการปฐมภูมิ',
    annualLimitNote: 'ไม่จำกัดจำนวนครั้งตามข้อบ่งชี้ทางทันตกรรม (ตรวจ/ขูด/อุด/ถอน ไม่เสียค่าใช้จ่าย)',
    requiredDocs: 'บัตรประชาชนตัวจริง หรือยืนยันตัวตนผ่านแอป ThaiID / เป๋าตัง',
    items: [
      {
        procedure: 'ตรวจสุขภาพช่องปาก ขูดหินปูน อุดฟัน ถอนฟัน',
        coverage: 'ครอบคลุมเต็มจำนวนตามสิทธิ',
        copayNote: '0 บาท (กรณีตรงตามหน่วยบริการประจำ)',
      },
      {
        procedure: 'ผ่าฟันคุด / รักษารากฟันน้ำนม-ฟันแท้ตามข้อบ่งชี้',
        coverage: 'ครอบคลุมตามเกณฑ์ สปสช.',
        copayNote: 'อาจต้องนัดหมายเฉพาะทางหรือส่งต่อตามดุลยพินิจทันตแพทย์',
      },
      {
        procedure: 'ทันตกรรมป้องกัน (เคลือบฟลูออไรด์ / เคลือบหลุมร่องฟัน)',
        coverage: 'ครอบคลุมตามกลุ่มวัยเป้าหมาย',
        copayNote: '0 บาท ตามเกณฑ์สิทธิป้องกันโรค สปสช.',
      },
    ],
  },
  SSS: {
    code: 'SSS',
    title: 'สิทธิประกันสังคม (มาตรา 33 / มาตรา 39)',
    shortLabel: 'ประกันสังคม (SSS)',
    mainUnitLabel: 'โรงพยาบาลรัฐทุกแห่ง (กรณีทันตกรรมไม่จำกัดเฉพาะ รพ.ตามบัตร)',
    summary:
      'ผู้ประกันตนสามารถเข้ารับบริการทันตกรรมที่โรงพยาบาลดอนพุดได้โดยไม่ต้องสำรองจ่ายภายในวงเงิน 900 บาท/ปี',
    annualLimitNote: 'วงเงินทันตกรรม 900 บาท/ปีปฏิทิน (ขูดหินปูน อุดฟัน ถอนฟัน ผ่าฟันคุด)',
    requiredDocs: 'บัตรประชาชนตัวจริง (ตรวจสอบวงเงินคงเหลือจากระบบประกันสังคม)',
    items: [
      {
        procedure: 'ขูดหินปูน อุดฟัน ถอนฟัน ผ่าฟันคุด',
        coverage: 'เบิกจ่ายตรงไม่เกิน 900 บาท/ปี',
        copayNote: 'ชำระเฉพาะส่วนเกินหากค่าบริการรวมเกิน 900 บาท/ปี',
      },
      {
        procedure: 'ฟันเทียมถอดได้บางส่วน / ทั้งปาก (ตามเกณฑ์ สปส.)',
        coverage: 'เบิกตามเพดานสิทธิ สปส.',
        copayNote: '1–5 ซี่ ไม่เกิน 1,300 บาท / มากกว่า 5 ซี่ ไม่เกิน 1,500 บาท (ในรอบ 5 ปี)',
      },
      {
        procedure: 'ตรวจสุขภาพช่องปากร่วมกับหัตถการ',
        coverage: 'รวมในวงเงิน 900 บาท/ปี',
        copayNote: 'ตรวจสอบสิทธิคงเหลือประจำปีก่อนทำหัตถการ',
      },
    ],
  },
  OFC: {
    code: 'OFC',
    title: 'สิทธิสวัสดิการข้าราชการ / พนักงานส่วนท้องถิ่น (เบิกจ่ายตรง กรมบัญชีกลาง)',
    shortLabel: 'ข้าราชการ/เบิกจ่ายตรง (OFC)',
    mainUnitLabel: 'โรงพยาบาลของรัฐทุกแห่งทั่วประเทศ (ระบบเบิกจ่ายตรง)',
    summary:
      'ใช้สิทธิเบิกจ่ายตรงกรมบัญชีกลางได้ที่แผนกทันตกรรมโรงพยาบาลดอนพุด โดยสแกนบัตรประชาชนยืนยันตัวตน ณ ห้องบัตร',
    annualLimitNote: 'เบิกจ่ายตรงตามอัตราที่กรมบัญชีกลางกำหนด ไม่ต้องสำรองจ่ายในรายการมาตรฐาน',
    requiredDocs: 'บัตรประชาชนตัวจริง (พร้อมยืนยันตัวตนระบบเบิกจ่ายตรง ณ จุดบริการ)',
    items: [
      {
        procedure: 'ตรวจช่องปาก ขูดหินปูน อุดฟัน ถอนฟัน ผ่าฟันคุด',
        coverage: 'เบิกจ่ายตรงตามอัตรากรมบัญชีกลาง',
        copayNote: 'ส่วนเกินเฉพาะรายการที่เกินอัตราเบิกจ่ายมาตรฐาน (ถ้ามี)',
      },
      {
        procedure: 'รักษารากฟันและศัลยกรรมช่องปาก',
        coverage: 'เบิกได้ตามอัตรา รพ.รัฐ',
        copayNote: 'เป็นไปตามข้อบ่งชี้และการนัดหมายของทันตแพทย์',
      },
      {
        procedure: 'ฟันเทียมถอดได้ / อุปกรณ์ทันตกรรมตามเกณฑ์',
        coverage: 'เบิกตามเพดานกรมบัญชีกลาง',
        copayNote: 'ระยะเวลาสิทธิซ้ำตามระเบียบกระทรวงการคลัง',
      },
    ],
  },
  SELF: {
    code: 'SELF',
    title: 'ชำระเงินเอง / ผู้รับบริการนอกสิทธิ',
    shortLabel: 'ชำระเงินเอง',
    mainUnitLabel: 'โรงพยาบาลดอนพุด (อัตราค่าบริการโรงพยาบาลของรัฐ)',
    summary: 'ชำระค่าบริการตามอัตราค่าธรรมเนียมมาตรฐานของโรงพยาบาลรัฐ',
    annualLimitNote: 'ไม่จำกัดวงเงิน คิดตามหัตถการจริง',
    requiredDocs: 'บัตรประชาชนตัวจริง หรือเลข HN',
    items: [
      {
        procedure: 'ตรวจสุขภาพช่องปาก / ขูดหินปูน / อุดฟัน / ถอนฟัน',
        coverage: 'อัตราโรงพยาบาลรัฐ',
        copayNote: 'แจ้งประมาณการค่าใช้จ่ายให้ทราบก่อนเริ่มรักษา',
      },
    ],
  },
  OTHER: {
    code: 'OTHER',
    title: 'สิทธิอื่นๆ (พรบ. / อปท. / รัฐวิสาหกิจ / ประกันเอกชน)',
    shortLabel: 'สิทธิอื่นๆ',
    mainUnitLabel: 'ตรวจสอบเอกสารสิทธิ์ ณ ห้องบัตร โรงพยาบาลดอนพุด',
    summary: 'ใช้เอกสารรับรองสิทธิ์หรือหนังสือส่งตัวจากต้นสังกัดประกอบการเข้ารับบริการ',
    annualLimitNote: 'เป็นไปตามเงื่อนไขของหน่วยงานต้นสังกัด',
    requiredDocs: 'บัตรประชาชนและหนังสือรับรองสิทธิ์จากต้นสังกัด',
    items: [
      {
        procedure: 'บริการทันตกรรมตามเกณฑ์ต้นสังกัด',
        coverage: 'ตรวจสอบเฉพาะราย',
        copayNote: 'โปรดติดต่อเจ้าหน้าที่ห้องบัตรก่อนเข้ารับบริการ',
      },
    ],
  },
};

export type InventoryCategory =
  | 'วัสดุอุดฟัน'
  | 'ยาชาและเวชภัณฑ์'
  | 'วัสดุพิมพ์ปากและป้องกัน'
  | 'เครื่องมือทันตกรรม'
  | 'อุปกรณ์ปลอดเชื้อ (CSSD)'
  | 'อื่นๆ';

export type InventoryTxType = 'withdraw' | 'restock' | 'adjust';

export const INVENTORY_CATEGORIES: InventoryCategory[] = [
  'วัสดุอุดฟัน',
  'ยาชาและเวชภัณฑ์',
  'วัสดุพิมพ์ปากและป้องกัน',
  'เครื่องมือทันตกรรม',
  'อุปกรณ์ปลอดเชื้อ (CSSD)',
  'อื่นๆ',
];

export const INVENTORY_STORAGE_LOCATIONS = [
  'ห้องคลังทันตกรรม รพ.ดอนพุด',
  'ตู้เวชภัณฑ์ ห้องตรวจ 1',
  'ตู้เวชภัณฑ์ ห้องตรวจ 2',
  'ห้องหัตถการ 3 (ศัลยกรรม)',
  'หน่วยจ่ายกลางปลอดเชื้อ (CSSD)',
];

export interface InventoryItem {
  id?: string;
  itemCode: string;
  name: string;
  category: InventoryCategory;
  unit: string;
  currentQty: number;
  reorderPoint: number;
  unitCost?: number;
  lotNumber?: string;
  expiryDate?: string;
  storageLocation?: string;
  updatedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InventoryTransaction {
  id?: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  txType: InventoryTxType;
  quantity: number;
  unit: string;
  balanceBefore: number;
  balanceAfter: number;
  txDate: string;
  txTime?: string;
  departmentRoom: string;
  requestedBy: string;
  referenceDoc?: string;
  note?: string;
  recordedByUid: string;
  createdAt?: unknown;
}

export type ScreeningRiskLevel = 'low' | 'moderate' | 'high';

export type CheckinScreeningStatus = 'submitted' | 'queued' | 'cancelled';

export interface CheckinScreening {
  id?: string;
  screeningDate: string;
  hn: string;
  patientName: string;
  phone?: string;
  pttype?: PtTypeCode;
  appointmentId?: string;
  serviceType: string;
  chiefComplaint?: string;
  painScore: number;
  hasDrugAllergy: boolean;
  allergyDetail?: string;
  takesAnticoagulant: boolean;
  hasUncontrolledChronic: boolean;
  isPregnant: boolean;
  hasFeverOrSwelling: boolean;
  riskLevel: ScreeningRiskLevel;
  riskSummary?: string;
  status: CheckinScreeningStatus;
  assignedQueueNumber?: string;
  assignedRoom?: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProcedureSupplyRule {
  preferredItemCode: string;
  keywordMatch: string;
  defaultQty: number;
  label: string;
}

export interface ProcedureAutomationPreset {
  tmCode: string;
  consumables: ProcedureSupplyRule[];
  followUpDays: number;
  followUpService: string;
  followUpReason: string;
}

export const PROCEDURE_AUTOMATION_PRESETS: Record<string, ProcedureAutomationPreset> = {
  '2330010': {
    tmCode: '2330010',
    consumables: [
      { preferredItemCode: 'PPE-GLOVE-M', keywordMatch: 'ถุงมือ', defaultQty: 1, label: 'ถุงมือตรวจโรค' },
      { preferredItemCode: 'CSSD-POUCH-M', keywordMatch: 'ซองพลาสติกปราศจากเชื้อ', defaultQty: 1, label: 'ซองปราศจากเชื้อชุดตรวจ' },
    ],
    followUpDays: 180,
    followUpService: 'ตรวจสุขภาพช่องปากและวางแผนการรักษา',
    followUpReason: 'นัดตรวจสุขภาพช่องปากประจำ 6 เดือน',
  },
  '2330020': {
    tmCode: '2330020',
    consumables: [
      { preferredItemCode: 'PPE-GLOVE-M', keywordMatch: 'ถุงมือ', defaultQty: 1, label: 'ถุงมือตรวจโรค' },
      { preferredItemCode: 'MED-CHX-012', keywordMatch: 'Chlorhexidine', defaultQty: 1, label: 'น้ำยาบ้วนปาก Chlorhexidine' },
      { preferredItemCode: 'INST-SCALER-G1', keywordMatch: 'หัวขูดหินปูน', defaultQty: 1, label: 'หัวขูดหินปูนปลอดเชื้อ' },
    ],
    followUpDays: 180,
    followUpService: 'ขูดหินปูนทั้งปาก (Scaling)',
    followUpReason: 'นัดขูดหินปูนและตรวจสุขภาพเหงือกทุก 6 เดือน',
  },
  '2377010': {
    tmCode: '2377010',
    consumables: [
      { preferredItemCode: 'MAT-COMP-A2', keywordMatch: 'Composite', defaultQty: 1, label: 'วัสดุอุดฟัน Composite Resin' },
      { preferredItemCode: 'MAT-ETCH-37', keywordMatch: 'Phosphoric', defaultQty: 1, label: 'น้ำยากัดผิวฟัน Acid Etch' },
      { preferredItemCode: 'PPE-GLOVE-M', keywordMatch: 'ถุงมือ', defaultQty: 1, label: 'ถุงมือตรวจโรค' },
    ],
    followUpDays: 180,
    followUpService: 'ตรวจสุขภาพช่องปากและวางแผนการรักษา',
    followUpReason: 'นัดตรวจเช็กวัสดุอุดฟันและสุขภาพช่องปาก 6 เดือน',
  },
  '2377020': {
    tmCode: '2377020',
    consumables: [
      { preferredItemCode: 'MAT-GI-01', keywordMatch: 'Glass Ionomer', defaultQty: 1, label: 'วัสดุรองพื้น/อุดฟัน GIC' },
      { preferredItemCode: 'PPE-GLOVE-M', keywordMatch: 'ถุงมือ', defaultQty: 1, label: 'ถุงมือตรวจโรค' },
    ],
    followUpDays: 180,
    followUpService: 'ตรวจสุขภาพช่องปากและวางแผนการรักษา',
    followUpReason: 'นัดขัดแต่งและตรวจติดตามวัสดุอุดฟัน',
  },
  '2378010': {
    tmCode: '2378010',
    consumables: [
      { preferredItemCode: 'MED-LIDO-2', keywordMatch: 'Lidocaine', defaultQty: 1, label: 'ยาชาเฉพาะที่ Lidocaine 2%' },
      { preferredItemCode: 'PPE-GLOVE-M', keywordMatch: 'ถุงมือ', defaultQty: 1, label: 'ถุงมือตรวจโรค' },
      { preferredItemCode: 'CSSD-POUCH-M', keywordMatch: 'ซองพลาสติกปราศจากเชื้อ', defaultQty: 1, label: 'ชุดคีมถอนฟันปลอดเชื้อ' },
    ],
    followUpDays: 7,
    followUpService: 'ตรวจสุขภาพช่องปากและวางแผนการรักษา',
    followUpReason: 'นัดตรวจแผลหลังถอนฟัน 7 วัน',
  },
  '2378020': {
    tmCode: '2378020',
    consumables: [
      { preferredItemCode: 'MED-LIDO-2', keywordMatch: 'Lidocaine', defaultQty: 1, label: 'ยาชาเฉพาะที่ Lidocaine 2%' },
      { preferredItemCode: 'MED-CHX-012', keywordMatch: 'Chlorhexidine', defaultQty: 1, label: 'น้ำยาบ้วนปากฆ่าเชื้อ' },
      { preferredItemCode: 'CSSD-POUCH-M', keywordMatch: 'ซองพลาสติกปราศจากเชื้อ', defaultQty: 1, label: 'ชุดผ่าตัดฟันคุดปลอดเชื้อ' },
      { preferredItemCode: 'PPE-GLOVE-M', keywordMatch: 'ถุงมือ', defaultQty: 1, label: 'ถุงมือตรวจโรค' },
    ],
    followUpDays: 7,
    followUpService: 'ตรวจสุขภาพช่องปากและวางแผนการรักษา',
    followUpReason: 'นัดตัดไหมและตรวจแผลผ่าฟันคุด 7 วัน',
  },
  '2379010': {
    tmCode: '2379010',
    consumables: [
      { preferredItemCode: 'MED-LIDO-2', keywordMatch: 'Lidocaine', defaultQty: 1, label: 'ยาชาเฉพาะที่ Lidocaine 2%' },
      { preferredItemCode: 'MAT-GI-01', keywordMatch: 'Glass Ionomer', defaultQty: 1, label: 'วัสดุอุดชั่วคราว GIC' },
      { preferredItemCode: 'PPE-GLOVE-M', keywordMatch: 'ถุงมือ', defaultQty: 1, label: 'ถุงมือตรวจโรค' },
    ],
    followUpDays: 14,
    followUpService: 'รักษารากฟัน (Endodontic Treatment)',
    followUpReason: 'นัดล้างคลองรากฟันและเปลี่ยนยาต่อเนื่อง 14 วัน',
  },
  '2330110': {
    tmCode: '2330110',
    consumables: [
      { preferredItemCode: 'MAT-ETCH-37', keywordMatch: 'Phosphoric', defaultQty: 1, label: 'น้ำยากัดผิวฟัน Acid Etch' },
      { preferredItemCode: 'PPE-GLOVE-M', keywordMatch: 'ถุงมือ', defaultQty: 1, label: 'ถุงมือตรวจโรค' },
    ],
    followUpDays: 180,
    followUpService: 'เคลือบหลุมร่องฟัน / เคลือบฟลูออไรด์',
    followUpReason: 'นัดเคลือบฟลูออไรด์/ตรวจหลุมร่องฟันซ้ำ 6 เดือน',
  },
};

export const DONPHUT_HOSPCODE = '10912';

export const NHSO_INSTYPE_MAP: Record<
  PtTypeCode,
  { instype: string; fundLabel: string; reimbursablePolicy: string }
> = {
  UC: {
    instype: '0100',
    fundLabel: 'กองทุนหลักประกันสุขภาพแห่งชาติ (สปสช. / UCS)',
    reimbursablePolicy: 'เบิกตามรายการ Fee Schedule / PPFS สปสช.',
  },
  SSS: {
    instype: '4200',
    fundLabel: 'กองทุนประกันสังคม (สปส. / วงเงิน 900 บ./ปี)',
    reimbursablePolicy: 'เบิกจ่ายตรงไม่เกิน 900 บาท/ปีปฏิทิน',
  },
  OFC: {
    instype: '1100',
    fundLabel: 'สิทธิสวัสดิการข้าราชการ (เบิกจ่ายตรง กรมบัญชีกลาง)',
    reimbursablePolicy: 'เบิกจ่ายตรงตามอัตรา CMI / กรมบัญชีกลาง',
  },
  SELF: {
    instype: '9100',
    fundLabel: 'ชำระเงินเอง (Out-of-Pocket)',
    reimbursablePolicy: 'เรียกเก็บตามอัตราค่าบริการโรงพยาบาล',
  },
  OTHER: {
    instype: '9900',
    fundLabel: 'สิทธิอื่นๆ / อปท. / พรบ.',
    reimbursablePolicy: 'เรียกเก็บตามหน่วยงานต้นสังกัด',
  },
};

