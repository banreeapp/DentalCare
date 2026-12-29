import React from 'react';
import {
  AlertCircle,
  Bell,
  CalendarCheck,
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  Database,
  LayoutDashboard,
  LogOut,
  Monitor,
  Moon,
  Package,
  Plus,
  QrCode,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Sun,
  UserPlus,
  Users,
} from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, signOutAccount } from '../lib/firebase';
import {
  addDaysToIsoDate,
  createAppointment,
  createTreatmentRecord,
  deleteQueueAtomic,
  enqueuePatientAtomic,
  fetchAllUsersForAdmin,
  fetchAppointments,
  fetchDentalInventory,
  fetchIntegrationSettings,
  fetchLineLogs,
  fetchPatients,
  fetchTreatments,
  getTotalCollectionCounts,
  importHosxpBatch,
  logLineNotification,
  markCheckinScreeningQueued,
  recordInventoryTransactionAtomic,
  saveIntegrationSettings,
  savePatientRecord,
  seedDonPhutSampleData,
  todayIsoDate,
  updateAppointmentDetails,
  updateAppointmentStatus,
  updateQueueStatusAtomic,
  updateUserRoleByAdmin,
} from '../lib/dentalService';
import {
  exportTreatmentsToCsv,
  generateHosxpCsvTemplate,
  parseHosxpCsv,
  type ParsedHosxpImport,
} from '../lib/hosxpCsv';
import {
  fetchServerIntegrationStatus,
  sendLineNotificationApi,
  type IntegrationServerStatus,
} from '../lib/lineClient';
import {
  DENTAL_PROCEDURE_CATALOG,
  DENTAL_ROOMS,
  DENTIST_ROSTER,
  PROCEDURE_AUTOMATION_PRESETS,
  PTTYPE_LABELS,
  TIME_SLOTS,
  type Appointment,
  type CheckinScreening,
  type IntegrationSetting,
  type InventoryItem,
  type LineNotificationLog,
  type PatientRecord,
  type PtTypeCode,
  type QueueItem,
  type QueuePriority,
  type TreatmentRecord,
  type UserProfile,
  type UserRole,
} from '../types/dental';
import { OdontogramChart } from './OdontogramChart';
import { LineFlexPreview } from './LineFlexPreview';
import { DailyReportPanel } from './DailyReportPanel';
import { AppointmentScheduleBoard } from './AppointmentScheduleBoard';
import { HosxpIntegrationPanel } from './HosxpIntegrationPanel';
import { DentalInventoryPanel } from './DentalInventoryPanel';
import { QrCheckinPosterModal } from './QrCheckinPosterModal';

type StaffTab = 'queue' | 'clinical' | 'appointments' | 'inventory' | 'integrations' | 'reports';

interface StaffWorkstationProps {
  userProfile: UserProfile;
  onSwitchView: (view: 'staff' | 'tv' | 'patient') => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

const QUEUE_STATUS_META: Record<
  QueueItem['status'],
  { label: string; textClass: string }
> = {
  waiting: { label: 'รอเรียกคิว', textClass: 'text-amber-700 dark:text-amber-400' },
  calling: { label: 'กำลังเรียกเข้าห้องตรวจ', textClass: 'text-teal-700 dark:text-teal-400 font-semibold' },
  in_treatment: { label: 'กำลังรับการรักษา', textClass: 'text-sky-700 dark:text-sky-400 font-semibold' },
  completed: { label: 'เสร็จสิ้นบริการ', textClass: 'text-emerald-700 dark:text-emerald-400' },
  skipped: { label: 'ข้ามคิวชั่วคราว', textClass: 'text-slate-500 dark:text-slate-400' },
};

export const StaffWorkstation: React.FC<StaffWorkstationProps> = ({
  userProfile,
  onSwitchView,
  theme,
  onToggleTheme,
}) => {
  const [activeTab, setActiveTab] = React.useState<StaffTab>('queue');
  const [todayDate] = React.useState(() => todayIsoDate());
  const [reportDate, setReportDate] = React.useState(() => todayIsoDate());

  const [queues, setQueues] = React.useState<QueueItem[]>([]);
  const [patients, setPatients] = React.useState<PatientRecord[]>([]);
  const [treatments, setTreatments] = React.useState<TreatmentRecord[]>([]);
  const [appointments, setAppointments] = React.useState<Appointment[]>([]);
  const [lineLogs, setLineLogs] = React.useState<LineNotificationLog[]>([]);
  const [allUsers, setAllUsers] = React.useState<UserProfile[]>([]);
  const [totalCounts, setTotalCounts] = React.useState({
    patients: 0,
    treatments: 0,
    appointments: 0,
  });

  const [serverStatus, setServerStatus] = React.useState<IntegrationServerStatus | null>(null);
  const [integrationSetting, setIntegrationSetting] = React.useState<IntegrationSetting>({
    lineOaName: 'แผนกทันตกรรม รพ.ดอนพุด',
    lineOaId: '@donphutdental',
    hosxpGatewayHost: '',
    autoNotifyBeforeQueues: 2,
    workingHours: 'จันทร์–ศุกร์ 08:30–16:00 น.',
    updatedByUid: userProfile.uid,
  });

  const [loading, setLoading] = React.useState(true);
  const [toast, setToast] = React.useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [latestFlexPreview, setLatestFlexPreview] = React.useState<{
    title: string;
    bodyText: string;
    hn: string;
    serviceType: string;
    deliveryMode: 'line_api' | 'preview_simulation';
    status: 'sent' | 'failed' | 'simulated';
  } | null>(null);

  // Queue creation state
  const [showQueueForm, setShowQueueForm] = React.useState(false);
  const [qHn, setQHn] = React.useState('');
  const [qName, setQName] = React.useState('');
  const [qPtType, setQPtType] = React.useState<PtTypeCode>('UC');
  const [qService, setQService] = React.useState('ตรวจสุขภาพช่องปากและขูดหินปูน');
  const [qRoom, setQRoom] = React.useState(DENTAL_ROOMS[0]);
  const [qDentist, setQDentist] = React.useState(DENTIST_ROSTER[0]);
  const [qPriority, setQPriority] = React.useState<QueuePriority>('normal');

  // Clinical / Odontogram state
  const [patientSearch, setPatientSearch] = React.useState('');
  const [selectedPatient, setSelectedPatient] = React.useState<PatientRecord | null>(null);
  const [selectedTooth, setSelectedTooth] = React.useState<string>('All');
  const [showPatientModal, setShowPatientModal] = React.useState(false);
  const [pForm, setPForm] = React.useState<{
    hn: string;
    pname: string;
    fname: string;
    lname: string;
    cidMasked: string;
    pttype: PtTypeCode;
    allergy: string;
    chronicDisease: string;
    phone: string;
    lineUserId: string;
  }>({
    hn: '',
    pname: 'นาย',
    fname: '',
    lname: '',
    cidMasked: '',
    pttype: 'UC',
    allergy: 'ไม่มีประวัติแพ้ยา',
    chronicDisease: '',
    phone: '',
    lineUserId: '',
  });

  const [txCatalogIdx, setTxCatalogIdx] = React.useState(0);
  const [txSurface, setTxSurface] = React.useState('O');
  const [txDentist, setTxDentist] = React.useState(DENTIST_ROSTER[0]);
  const [txFee, setTxFee] = React.useState<number>(DENTAL_PROCEDURE_CATALOG[0].defaultFee);
  const [txNote, setTxNote] = React.useState('');

  // Inventory & Check-in Screenings & Follow-up Recall automation state
  const [inventoryItems, setInventoryItems] = React.useState<InventoryItem[]>([]);
  const [todayScreenings, setTodayScreenings] = React.useState<CheckinScreening[]>([]);
  const [showQrPosterModal, setShowQrPosterModal] = React.useState(false);
  const [txDispenseRoom, setTxDispenseRoom] = React.useState(DENTAL_ROOMS[0]);
  const [autoDeductSelection, setAutoDeductSelection] = React.useState<
    Record<string, { enabled: boolean; qty: number }>
  >({});
  const [autoFollowUpEnabled, setAutoFollowUpEnabled] = React.useState(true);
  const [followUpDate, setFollowUpDate] = React.useState(() =>
    addDaysToIsoDate(todayDate, 180)
  );
  const [followUpSlot, setFollowUpSlot] = React.useState(TIME_SLOTS[0]);
  const [followUpService, setFollowUpService] = React.useState(
    DENTAL_PROCEDURE_CATALOG[0].procedureName
  );
  const [followUpNote, setFollowUpNote] = React.useState(
    'นัดตรวจสุขภาพช่องปากประจำ 6 เดือน'
  );

  // Appointments state
  const [apptFilter, setApptFilter] = React.useState<'all' | Appointment['status']>('all');
  const [showNewApptForm, setShowNewApptForm] = React.useState(false);
  const [newAppt, setNewAppt] = React.useState({
    hn: '',
    patientName: '',
    phone: '',
    pttype: 'UC' as PtTypeCode,
    appointmentDate: todayDate,
    timeSlot: TIME_SLOTS[0],
    serviceType: 'ขูดหินปูนทั้งปาก (Scaling)',
    dentistName: DENTIST_ROSTER[0],
    notes: '',
  });

  // HOSxP CSV import preview state
  const [csvPreview, setCsvPreview] = React.useState<ParsedHosxpImport | null>(null);
  const [busyAction, setBusyAction] = React.useState(false);

  const notify = React.useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const loadCoreData = React.useCallback(async () => {
    setLoading(true);
    try {
      const [pList, tList, aList, logs, counts, srvStatus, savedSetting, invList] =
        await Promise.all([
          fetchPatients(userProfile.role, userProfile.uid),
          fetchTreatments(userProfile.role, userProfile.uid),
          fetchAppointments(userProfile.role, userProfile.uid),
          fetchLineLogs(),
          getTotalCollectionCounts(),
          fetchServerIntegrationStatus(),
          fetchIntegrationSettings(),
          fetchDentalInventory(),
        ]);
      setPatients(pList);
      setTreatments(tList);
      setAppointments(aList);
      setLineLogs(logs);
      setTotalCounts(counts);
      setInventoryItems(invList);
      if (srvStatus) setServerStatus(srvStatus);
      if (savedSetting) setIntegrationSetting(savedSetting);
      if (pList.length > 0 && !selectedPatient) {
        setSelectedPatient(pList[0]);
      }
      if (userProfile.role === 'admin') {
        const usersList = await fetchAllUsersForAdmin();
        setAllUsers(usersList);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลได้');
    } finally {
      setLoading(false);
    }
  }, [userProfile.role, userProfile.uid, notify, selectedPatient]);

  React.useEffect(() => {
    loadCoreData();
  }, [loadCoreData]);

  // Real-time queue listener for today
  React.useEffect(() => {
    const q = query(
      collection(db, 'queues'),
      where('queueDate', '==', todayDate),
      limit(80)
    );
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as QueueItem) }));
        list.sort((a, b) => a.queueNumber.localeCompare(b.queueNumber));
        setQueues(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'queues');
      }
    );
    return unsubscribe;
  }, [todayDate]);

  // Real-time QR self check-in screenings listener for today
  React.useEffect(() => {
    const q = query(
      collection(db, 'checkin_screenings'),
      where('screeningDate', '==', todayDate),
      limit(50)
    );
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as CheckinScreening),
        }));
        setTodayScreenings(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'checkin_screenings');
      }
    );
    return unsubscribe;
  }, [todayDate]);

  // Matched inventory supply kit for the currently selected dental procedure
  const matchedSupplyKit = React.useMemo(() => {
    const proc = DENTAL_PROCEDURE_CATALOG[txCatalogIdx];
    const preset = PROCEDURE_AUTOMATION_PRESETS[proc.tmCode];
    if (!preset || inventoryItems.length === 0) return [];
    const results: Array<{
      ruleLabel: string;
      defaultQty: number;
      item: InventoryItem;
    }> = [];
    const seenIds = new Set<string>();
    for (const rule of preset.consumables) {
      const found =
        inventoryItems.find((inv) => inv.itemCode === rule.preferredItemCode) ||
        inventoryItems.find(
          (inv) =>
            inv.name.toLowerCase().includes(rule.keywordMatch.toLowerCase()) ||
            inv.itemCode.toLowerCase().includes(rule.keywordMatch.toLowerCase())
        );
      if (found) {
        const key = found.id || found.itemCode;
        if (!seenIds.has(key)) {
          seenIds.add(key);
          results.push({
            ruleLabel: rule.label,
            defaultQty: rule.defaultQty,
            item: found,
          });
        }
      }
    }
    return results;
  }, [txCatalogIdx, inventoryItems]);

  React.useEffect(() => {
    const proc = DENTAL_PROCEDURE_CATALOG[txCatalogIdx];
    const preset = PROCEDURE_AUTOMATION_PRESETS[proc.tmCode];
    if (preset) {
      setFollowUpDate(addDaysToIsoDate(todayDate, preset.followUpDays));
      setFollowUpService(preset.followUpService);
      setFollowUpNote(preset.followUpReason);
    }
    const nextSel: Record<string, { enabled: boolean; qty: number }> = {};
    for (const entry of matchedSupplyKit) {
      const key = entry.item.id || entry.item.itemCode;
      nextSel[key] = {
        enabled: entry.item.currentQty >= entry.defaultQty,
        qty: entry.defaultQty,
      };
    }
    setAutoDeductSelection(nextSel);
  }, [txCatalogIdx, matchedSupplyKit, todayDate]);

  const nextQueueNumber = React.useMemo(() => {
    const maxNum = queues.reduce((max, q) => {
      const m = q.queueNumber.match(/\d+/);
      return m ? Math.max(max, Number(m[0])) : max;
    }, 0);
    return `D${String(maxNum + 1).padStart(3, '0')}`;
  }, [queues]);

  const handleCreateQueue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qHn.trim() || !qName.trim()) return;
    setBusyAction(true);
    try {
      const matchedPatient = patients.find((p) => p.hn === qHn.trim());
      await enqueuePatientAtomic({
        queueNumber: nextQueueNumber,
        queueDate: todayDate,
        hn: qHn.trim(),
        patientName: qName.trim(),
        patientUid: matchedPatient?.ownerUid || '',
        pttype: qPtType,
        serviceType: qService,
        roomNumber: qRoom,
        dentistName: qDentist,
        priority: qPriority,
        lineUserId: matchedPatient?.lineUserId || '',
      });
      setShowQueueForm(false);
      setQHn('');
      setQName('');
      notify('success', `ออกบัตรคิวหมายเลข ${nextQueueNumber} และอัปเดตหน้าจอ TV แล้ว`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'ไม่สามารถสร้างคิวได้');
    } finally {
      setBusyAction(false);
    }
  };

  const handleAcceptSelfCheckin = async (scr: CheckinScreening) => {
    if (!scr.id) return;
    setBusyAction(true);
    try {
      const matchedPatient = patients.find((p) => p.hn === scr.hn);
      const assignedRoom =
        scr.riskLevel === 'high' ? DENTAL_ROOMS[2] || DENTAL_ROOMS[0] : DENTAL_ROOMS[0];
      const priority: QueuePriority =
        scr.riskLevel === 'high' ? 'urgent' : scr.isPregnant ? 'elderly' : 'normal';
      const alertText = scr.riskSummary
        ? `${scr.riskSummary}${scr.chiefComplaint ? ` (${scr.chiefComplaint})` : ''}`
        : scr.chiefComplaint || '';

      await enqueuePatientAtomic({
        queueNumber: nextQueueNumber,
        queueDate: todayDate,
        hn: scr.hn,
        patientName: scr.patientName,
        patientUid: matchedPatient?.ownerUid || scr.ownerUid,
        pttype: scr.pttype || matchedPatient?.pttype || 'UC',
        serviceType: scr.serviceType,
        roomNumber: assignedRoom,
        dentistName: DENTIST_ROSTER[0],
        priority,
        lineUserId: matchedPatient?.lineUserId || '',
        riskLevel: scr.riskLevel,
        medicalAlert: alertText,
      });

      await markCheckinScreeningQueued(scr.id, nextQueueNumber, assignedRoom);

      if (scr.appointmentId) {
        await updateAppointmentStatus(scr.appointmentId, 'checked_in').catch(() => undefined);
        const updatedAppts = await fetchAppointments(userProfile.role, userProfile.uid);
        setAppointments(updatedAppts);
      }

      notify(
        'success',
        `รับผู้ป่วย QR เช็กอินเข้าคิว ${nextQueueNumber} (${assignedRoom}) พร้อมแจ้งเตือนคัดกรองแล้ว`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'รับคิวจาก QR เช็กอินไม่สำเร็จ');
    } finally {
      setBusyAction(false);
    }
  };

  const handleQueueAction = async (
    item: QueueItem,
    nextStatus: QueueItem['status'],
    sendLineType?: 'queue_calling' | 'queue_reminder'
  ) => {
    if (!item.id) return;
    setBusyAction(true);
    try {
      await updateQueueStatusAtomic(item.id, nextStatus, {
        lineNotified: sendLineType ? true : item.lineNotified,
        waitMinutes: nextStatus === 'completed' ? Math.max(5, item.waitMinutes || 12) : item.waitMinutes,
      });

      if (sendLineType) {
        const res = await sendLineNotificationApi({
          hn: item.hn,
          recipientName: item.patientName,
          type: sendLineType,
          queueNumber: item.queueNumber,
          roomNumber: item.roomNumber,
          serviceType: item.serviceType,
          lineUserId: item.lineUserId,
        });
        const previewTitle =
          res.flexPayload?.altText?.split(':')[0] || `แจ้งเตือนคิว ${item.queueNumber}`;
        const bodyText = res.flexPayload?.altText || `เชิญคิว ${item.queueNumber} เข้า ${item.roomNumber}`;
        await logLineNotification({
          hn: item.hn,
          recipientName: item.patientName,
          type: sendLineType,
          deliveryMode: res.deliveryMode,
          status: res.status,
          messageSummary: bodyText.slice(0, 380),
          flexPreviewTitle: previewTitle.slice(0, 120),
        });
        setLatestFlexPreview({
          title: previewTitle,
          bodyText,
          hn: item.hn,
          serviceType: item.serviceType,
          deliveryMode: res.deliveryMode,
          status: res.status,
        });
        const updatedLogs = await fetchLineLogs();
        setLineLogs(updatedLogs);
      }

      notify(
        'success',
        sendLineType
          ? `อัปเดตคิว ${item.queueNumber} และส่งแจ้งเตือน LINE OA แล้ว`
          : `อัปเดตสถานะคิว ${item.queueNumber} เรียบร้อย`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'อัปเดตคิวไม่สำเร็จ');
    } finally {
      setBusyAction(false);
    }
  };

  const handleOpenPatientInChart = (item: QueueItem) => {
    const found = patients.find((p) => p.hn === item.hn);
    if (found) {
      setSelectedPatient(found);
    } else {
      setSelectedPatient({
        hn: item.hn,
        fname: item.patientName,
        lname: '',
        pttype: item.pttype || 'UC',
        pttypeName: PTTYPE_LABELS[item.pttype || 'UC'],
        ownerUid: item.patientUid || '',
      });
    }
    setActiveTab('clinical');
  };

  const filteredPatients = React.useMemo(() => {
    const term = patientSearch.trim().toLowerCase();
    if (!term) return patients;
    return patients.filter(
      (p) =>
        p.hn.toLowerCase().includes(term) ||
        `${p.pname || ''}${p.fname} ${p.lname}`.toLowerCase().includes(term) ||
        (p.phone || '').includes(term)
    );
  }, [patients, patientSearch]);

  const patientTreatments = React.useMemo(() => {
    if (!selectedPatient) return [];
    return treatments.filter((t) => t.hn === selectedPatient.hn);
  }, [treatments, selectedPatient]);

  const visibleTreatments = React.useMemo(() => {
    if (selectedTooth === 'All') return patientTreatments;
    return patientTreatments.filter((t) => t.toothNumber === selectedTooth);
  }, [patientTreatments, selectedTooth]);

  const handleSavePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pForm.hn.trim() || !pForm.fname.trim()) return;
    setBusyAction(true);
    try {
      const exists = patients.some((p) => p.hn === pForm.hn.trim());
      const record: Omit<PatientRecord, 'createdAt' | 'updatedAt'> = {
        hn: pForm.hn.trim(),
        pname: pForm.pname,
        fname: pForm.fname.trim(),
        lname: pForm.lname.trim() || '-',
        cidMasked: pForm.cidMasked.trim(),
        pttype: pForm.pttype,
        pttypeName: PTTYPE_LABELS[pForm.pttype],
        allergy: pForm.allergy.trim(),
        chronicDisease: pForm.chronicDisease.trim(),
        phone: pForm.phone.trim(),
        lineUserId: pForm.lineUserId.trim(),
        ownerUid: '',
      };
      await savePatientRecord(record, exists);
      const updated = await fetchPatients(userProfile.role, userProfile.uid);
      setPatients(updated);
      const saved = updated.find((p) => p.hn === record.hn);
      if (saved) setSelectedPatient(saved);
      setShowPatientModal(false);
      notify('success', `บันทึกข้อมูลผู้ป่วย HN ${record.hn} เรียบร้อย`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'บันทึกข้อมูลผู้ป่วยไม่สำเร็จ');
    } finally {
      setBusyAction(false);
    }
  };

  const handleAddTreatment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatient) return;
    const proc = DENTAL_PROCEDURE_CATALOG[txCatalogIdx];
    setBusyAction(true);
    try {
      const vn = `VN${todayDate.replace(/-/g, '').slice(2)}${Date.now().toString().slice(-4)}`;
      await createTreatmentRecord({
        vn,
        hn: selectedPatient.hn,
        patientUid: selectedPatient.ownerUid || '',
        patientName: `${selectedPatient.pname || ''}${selectedPatient.fname} ${selectedPatient.lname}`.trim(),
        visitDate: todayDate,
        visitTime: new Date().toTimeString().slice(0, 5),
        toothNumber: selectedTooth,
        surface: selectedTooth === 'All' ? '-' : txSurface,
        icd10: proc.icd10,
        tmCode: proc.tmCode,
        procedureName: proc.procedureName,
        category: proc.category,
        dentistName: txDentist,
        pttype: selectedPatient.pttype,
        fee: txFee,
        clinicalNote: txNote.trim(),
        source: 'clinic_entry',
      });

      // 1. Auto-deduct selected dental supplies from inventory atomically
      let deductedCount = 0;
      let skippedLowStock = 0;
      const nowTime = new Date().toTimeString().slice(0, 5);
      for (const entry of matchedSupplyKit) {
        const key = entry.item.id || entry.item.itemCode;
        const sel = autoDeductSelection[key];
        if (!sel || !sel.enabled || sel.qty <= 0) continue;
        if (entry.item.currentQty < sel.qty) {
          skippedLowStock += 1;
          continue;
        }
        try {
          await recordInventoryTransactionAtomic({
            itemId: entry.item.id || entry.item.itemCode,
            txType: 'withdraw',
            quantity: sel.qty,
            txDate: todayDate,
            txTime: nowTime,
            departmentRoom: txDispenseRoom,
            requestedBy: txDentist,
            referenceDoc: vn,
            note: `ตัดสต็อกอัตโนมัติ: ${proc.procedureName} (HN ${selectedPatient.hn} ซี่ ${selectedTooth})`,
          });
          deductedCount += 1;
        } catch {
          skippedLowStock += 1;
        }
      }

      // 2. Auto-schedule follow-up recall appointment if enabled
      let followUpCreated = false;
      if (autoFollowUpEnabled && followUpDate) {
        await createAppointment({
          hn: selectedPatient.hn,
          patientName: `${selectedPatient.pname || ''}${selectedPatient.fname} ${selectedPatient.lname}`.trim(),
          phone: selectedPatient.phone || '',
          pttype: selectedPatient.pttype,
          appointmentDate: followUpDate,
          timeSlot: followUpSlot,
          serviceType: followUpService,
          dentistName: txDentist,
          status: 'confirmed',
          lineNotified: false,
          notes: `${followUpNote} (เชื่อมอัตโนมัติจาก ${vn})`,
        });
        followUpCreated = true;
      }

      setTxNote('');
      const [updatedTx, updatedAppts, updatedInv, counts] = await Promise.all([
        fetchTreatments(userProfile.role, userProfile.uid),
        fetchAppointments(userProfile.role, userProfile.uid),
        fetchDentalInventory(),
        getTotalCollectionCounts(),
      ]);
      setTreatments(updatedTx);
      setAppointments(updatedAppts);
      setInventoryItems(updatedInv);
      setTotalCounts(counts);

      const summaryParts = [`บันทึกหัตถการ ${proc.procedureName} (ซี่ ${selectedTooth})`];
      if (deductedCount > 0) summaryParts.push(`ตัดสต็อกวัสดุ ${deductedCount} รายการ`);
      if (skippedLowStock > 0) summaryParts.push(`ข้ามวัสดุสต็อกไม่พอ ${skippedLowStock} รายการ`);
      if (followUpCreated) summaryParts.push(`สร้างนัดติดตามผล ${followUpDate}`);
      notify('success', summaryParts.join(' · '));
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'ไม่สามารถบันทึกหัตถการได้');
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmAppointmentAndNotify = async (appt: Appointment) => {
    if (!appt.id) return;
    setBusyAction(true);
    try {
      await updateAppointmentStatus(appt.id, 'confirmed', { lineNotified: true });
      const matched = patients.find((p) => p.hn === appt.hn);
      const res = await sendLineNotificationApi({
        hn: appt.hn,
        recipientName: appt.patientName,
        type: 'appointment_confirm',
        appointmentDate: appt.appointmentDate,
        timeSlot: appt.timeSlot,
        serviceType: appt.serviceType,
        lineUserId: matched?.lineUserId,
      });
      const bodyText =
        res.flexPayload?.altText ||
        `ยืนยันนัด ${appt.appointmentDate} เวลา ${appt.timeSlot} น.`;
      await logLineNotification({
        hn: appt.hn,
        recipientName: appt.patientName,
        type: 'appointment_confirm',
        deliveryMode: res.deliveryMode,
        status: res.status,
        messageSummary: bodyText.slice(0, 380),
        flexPreviewTitle: 'ยืนยันการนัดหมายทันตกรรม',
      });
      setLatestFlexPreview({
        title: 'ยืนยันการนัดหมายทันตกรรม',
        bodyText,
        hn: appt.hn,
        serviceType: appt.serviceType,
        deliveryMode: res.deliveryMode,
        status: res.status,
      });
      const [updatedAppts, updatedLogs] = await Promise.all([
        fetchAppointments(userProfile.role, userProfile.uid),
        fetchLineLogs(),
      ]);
      setAppointments(updatedAppts);
      setLineLogs(updatedLogs);
      notify('success', `ยืนยันนัดหมายและส่ง LINE OA ให้ ${appt.patientName} แล้ว`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'ยืนยันนัดหมายไม่สำเร็จ');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCheckInAppointment = async (appt: Appointment) => {
    if (!appt.id) return;
    setBusyAction(true);
    try {
      const matched = patients.find((p) => p.hn === appt.hn);
      await updateAppointmentStatus(appt.id, 'checked_in');
      await enqueuePatientAtomic({
        queueNumber: nextQueueNumber,
        queueDate: todayDate,
        hn: appt.hn,
        patientName: appt.patientName,
        patientUid: appt.ownerUid || matched?.ownerUid || '',
        pttype: appt.pttype || matched?.pttype || 'UC',
        serviceType: appt.serviceType,
        roomNumber: DENTAL_ROOMS[0],
        dentistName: appt.dentistName || DENTIST_ROSTER[0],
        priority: 'normal',
        lineUserId: matched?.lineUserId || '',
      });
      const updatedAppts = await fetchAppointments(userProfile.role, userProfile.uid);
      setAppointments(updatedAppts);
      notify('success', `เช็กอิน ${appt.patientName} ออกบัตรคิว ${nextQueueNumber} เรียบร้อย`);
      setActiveTab('queue');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'เช็กอินไม่สำเร็จ');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateStaffAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAppt.hn.trim() || !newAppt.patientName.trim()) return;
    setBusyAction(true);
    try {
      await createAppointment({
        hn: newAppt.hn.trim(),
        patientName: newAppt.patientName.trim(),
        phone: newAppt.phone.trim(),
        pttype: newAppt.pttype,
        appointmentDate: newAppt.appointmentDate,
        timeSlot: newAppt.timeSlot,
        serviceType: newAppt.serviceType,
        dentistName: newAppt.dentistName,
        status: 'confirmed',
        lineNotified: false,
        notes: newAppt.notes.trim(),
      });
      const updated = await fetchAppointments(userProfile.role, userProfile.uid);
      setAppointments(updated);
      setShowNewApptForm(false);
      notify('success', 'สร้างรายการนัดหมายใหม่เรียบร้อย');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'ไม่สามารถสร้างนัดหมายได้');
    } finally {
      setBusyAction(false);
    }
  };

  const handleUpdateAppointment = async (
    appointmentId: string,
    updates: {
      appointmentDate?: string;
      timeSlot?: string;
      serviceType?: string;
      dentistName?: string;
      notes?: string;
      oappId?: string;
    }
  ) => {
    setBusyAction(true);
    try {
      await updateAppointmentDetails(appointmentId, updates);
      const updated = await fetchAppointments(userProfile.role, userProfile.uid);
      setAppointments(updated);
      notify('success', 'อัปเดตตารางนัดหมายเรียบร้อยแล้ว');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'ไม่สามารถแก้ไขนัดหมายได้');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCancelAppointment = async (appt: Appointment) => {
    if (!appt.id) return;
    setBusyAction(true);
    try {
      await updateAppointmentStatus(appt.id, 'cancelled');
      const updated = await fetchAppointments(userProfile.role, userProfile.uid);
      setAppointments(updated);
      notify('success', `ยกเลิกนัดหมายของ ${appt.patientName} แล้ว`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'ไม่สามารถยกเลิกนัดหมายได้');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const parsed = parseHosxpCsv(text, userProfile.uid);
      setCsvPreview(parsed);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleCommitCsvImport = async () => {
    if (!csvPreview) return;
    setBusyAction(true);
    try {
      const result = await importHosxpBatch(csvPreview.patients, csvPreview.treatments);
      setCsvPreview(null);
      await loadCoreData();
      notify(
        'success',
        `นำเข้าข้อมูลจาก HOSxP สำเร็จ: ผู้ป่วย ${result.importedPatients} ราย, หัตถการ ${result.importedTreatments} รายการ`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'นำเข้า CSV ไม่สำเร็จ');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSeedDemo = async () => {
    setBusyAction(true);
    try {
      const count = await seedDonPhutSampleData();
      await loadCoreData();
      notify('success', `โหลดข้อมูลตัวอย่างแผนกทันตกรรม รพ.ดอนพุด (${count} รายการ) เรียบร้อย`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'โหลดข้อมูลตัวอย่างไม่สำเร็จ');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDownloadCsvTemplate = () => {
    const csv = generateHosxpCsvTemplate();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'hosxp-dental-import-template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportAllTreatments = () => {
    const csv = exportTreatmentsToCsv(treatments);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `donphut-hosxp-treatments-${todayDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveIntegrationSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    try {
      await saveIntegrationSettings(integrationSetting);
      notify('success', 'บันทึกการตั้งค่าระบบเรียบร้อย');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'บันทึกการตั้งค่าไม่สำเร็จ');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRoleChange = async (targetUid: string, newRole: UserRole) => {
    setBusyAction(true);
    try {
      await updateUserRoleByAdmin(targetUid, newRole);
      const usersList = await fetchAllUsersForAdmin();
      setAllUsers(usersList);
      notify('success', 'อัปเดตสิทธิ์ผู้ใช้งานเรียบร้อย');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'อัปเดตสิทธิ์ไม่สำเร็จ');
    } finally {
      setBusyAction(false);
    }
  };

  const roleLabel =
    userProfile.role === 'admin'
      ? 'ผู้ดูแลระบบ'
      : userProfile.role === 'dentist'
      ? 'ทันตแพทย์'
      : 'เจ้าหน้าที่ทันตกรรม';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="no-print w-full lg:w-64 bg-white dark:bg-slate-900 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between shrink-0">
        <div>
          <div className="px-5 py-5 border-b border-slate-200 dark:border-slate-800">
            <div className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Don Phut DentalCare
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              แผนกทันตกรรม รพ.ดอนพุด
            </div>
          </div>

          <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
            {[
              { id: 'queue' as const, label: 'คิวตรวจวันนี้', icon: ClipboardList },
              { id: 'clinical' as const, label: 'ตรวจรักษา & HOSxP', icon: Stethoscope },
              { id: 'appointments' as const, label: 'นัดหมายออนไลน์', icon: CalendarCheck },
              { id: 'inventory' as const, label: 'คลังวัสดุทันตกรรม', icon: Package },
              { id: 'integrations' as const, label: 'HOSxP & LINE OA', icon: Database },
              { id: 'reports' as const, label: 'รายงานรายวัน / รายเดือน', icon: LayoutDashboard },
            ].map((nav) => {
              const Icon = nav.icon;
              const active = activeTab === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => setActiveTab(nav.id)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200 border border-teal-200 dark:border-teal-800'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 ${
                      active ? 'text-teal-700 dark:text-teal-400' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span>{nav.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
              className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
            >
              <span className="flex items-center gap-2">
                {theme === 'dark' ? (
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-slate-600" />
                )}
                <span>{theme === 'dark' ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}</span>
              </span>
              <span className="text-[11px] text-slate-400 dark:text-slate-400">
                {theme === 'dark' ? 'Dark' : 'Light'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSwitchView('tv')}
              className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Monitor className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                เปิดหน้าจอทีวีคิว
              </span>
              <span className="text-[11px] text-slate-400 dark:text-slate-400">TV</span>
            </button>
            <button
              type="button"
              onClick={() => onSwitchView('patient')}
              className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Users className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                มุมมองผู้ป่วย LINE
              </span>
              <span className="text-[11px] text-slate-400 dark:text-slate-400">Portal</span>
            </button>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {userProfile.displayName}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{roleLabel}</div>
            </div>
            <button
              type="button"
              onClick={() => signOutAccount()}
              title="ออกจากระบบ"
              className="p-2 text-slate-500 dark:text-slate-400 hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-lg transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Context Bar */}
        <header className="no-print bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 py-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              โรงพยาบาลดอนพุด <span aria-hidden="true">/</span> แผนกทันตกรรม{' '}
              <span aria-hidden="true">/</span>{' '}
              <span className="text-slate-800 dark:text-slate-100 font-medium">
                {activeTab === 'queue' && 'ระบบคิวและเรียกตรวจ'}
                {activeTab === 'clinical' && 'เวชระเบียน ผังฟัน และประวัติ HOSxP'}
                {activeTab === 'appointments' && 'นัดหมายออนไลน์และเช็กอิน'}
                {activeTab === 'inventory' && 'คลังวัสดุและเครื่องมือทันตกรรม (เบิก-จ่าย)'}
                {activeTab === 'integrations' && 'เชื่อมต่อ HOSxP และ LINE OA'}
                {activeTab === 'reports' && 'Dashboard รายงานสรุปรายวันและรายเดือน'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">โหมดสว่าง</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-slate-600" />
                  <span className="hidden sm:inline">โหมดมืด</span>
                </>
              )}
            </button>
            {patients.length === 0 && (
              <button
                type="button"
                disabled={busyAction}
                onClick={handleSeedDemo}
                className="px-3.5 py-2 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-colors whitespace-nowrap shrink-0"
              >
                โหลดข้อมูลตัวอย่าง HOSxP
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setActiveTab('queue');
                setShowQueueForm(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              ออกบัตรคิวใหม่
            </button>
          </div>
        </header>

        {/* Toast Feedback */}
        {toast && (
          <div className="no-print px-6 pt-4">
            <div
              className={`px-4 py-3 rounded-lg border text-xs font-medium flex items-center justify-between gap-3 ${
                toast.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
              }`}
            >
              <span className="flex items-center gap-2">
                {toast.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                )}
                {toast.text}
              </span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              >
                ปิด
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-6">
          {/* TAB 1: LIVE QUEUE */}
          {activeTab === 'queue' && (
            <div className="space-y-6">
              {/* Summary Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500 dark:text-slate-400">รอเรียกตรวจ</div>
                  <div className="text-2xl font-semibold font-mono text-amber-700 dark:text-amber-400 mt-1 tabular-nums">
                    {queues.filter((q) => q.status === 'waiting').length}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500 dark:text-slate-400">กำลังเรียก / ในห้องตรวจ</div>
                  <div className="text-2xl font-semibold font-mono text-teal-700 dark:text-teal-400 mt-1 tabular-nums">
                    {queues.filter((q) => q.status === 'calling' || q.status === 'in_treatment').length}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500 dark:text-slate-400">เสร็จสิ้นวันนี้</div>
                  <div className="text-2xl font-semibold font-mono text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                    {queues.filter((q) => q.status === 'completed').length}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500 dark:text-slate-400">นัดหมายวันนี้</div>
                  <div className="text-2xl font-semibold font-mono text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                    {appointments.filter((a) => a.appointmentDate === todayDate).length}
                  </div>
                </div>
              </div>

              {/* Walk-in Queue Creation Form */}
              {showQueueForm && (
                <form
                  onSubmit={handleCreateQueue}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      ออกบัตรคิวผู้ป่วย Walk-in (หมายเลขถัดไป:{' '}
                      <span className="font-mono text-teal-700 dark:text-teal-400">{nextQueueNumber}</span>)
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowQueueForm(false)}
                      className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      ยกเลิก
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        เลือกจากทะเบียน HOSxP หรือกรอก HN
                      </label>
                      <input
                        type="text"
                        required
                        list="hosxp-patient-hn-list"
                        value={qHn}
                        onChange={(e) => {
                          const val = e.target.value;
                          setQHn(val);
                          const match = patients.find((p) => p.hn === val);
                          if (match) {
                            setQName(`${match.pname || ''}${match.fname} ${match.lname}`.trim());
                            setQPtType(match.pttype);
                          }
                        }}
                        placeholder="เช่น 6700101"
                        className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg font-mono focus:outline-none focus:border-teal-600 dark:focus:border-teal-500"
                      />
                      <datalist id="hosxp-patient-hn-list">
                        {patients.map((p) => (
                          <option key={p.hn} value={p.hn}>
                            {p.hn} — {p.pname}
                            {p.fname} {p.lname}
                          </option>
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        ชื่อ-นามสกุลผู้รับบริการ
                      </label>
                      <input
                        type="text"
                        required
                        value={qName}
                        onChange={(e) => setQName(e.target.value)}
                        placeholder="เช่น นายสมชาย ใจดี"
                        className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:border-teal-600 dark:focus:border-teal-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        สิทธิ์การรักษา (HOSxP)
                      </label>
                      <select
                        value={qPtType}
                        onChange={(e) => setQPtType(e.target.value as PtTypeCode)}
                        className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-500"
                      >
                        {Object.entries(PTTYPE_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        บริการทันตกรรม
                      </label>
                      <select
                        value={qService}
                        onChange={(e) => setQService(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-500"
                      >
                        {DENTAL_PROCEDURE_CATALOG.map((p) => (
                          <option key={p.tmCode} value={p.procedureName}>
                            {p.procedureName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        ห้องตรวจ & ทันตแพทย์
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={qRoom}
                          onChange={(e) => setQRoom(e.target.value)}
                          className="w-full px-2.5 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        >
                          {DENTAL_ROOMS.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                        <select
                          value={qDentist}
                          onChange={(e) => setQDentist(e.target.value)}
                          className="w-full px-2.5 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        >
                          {DENTIST_ROSTER.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        ระดับความเร่งด่วน
                      </label>
                      <select
                        value={qPriority}
                        onChange={(e) => setQPriority(e.target.value as QueuePriority)}
                        className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                      >
                        <option value="normal">ปกติ</option>
                        <option value="elderly">ผู้สูงอายุ / หญิงตั้งครรภ์</option>
                        <option value="urgent">เร่งด่วน / ปวดบวมเฉียบพลัน</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={busyAction}
                      className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors"
                    >
                      ยืนยันออกบัตรคิว {nextQueueNumber}
                    </button>
                  </div>
                </form>
              )}

              {/* Pending QR Self Check-ins & Risk Screenings */}
              {todayScreenings.filter((s) => s.status === 'submitted').length > 0 && (
                <div className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800/80 rounded-xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-amber-200/70 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        ผู้ป่วยสแกน QR เช็กอินและส่งผลคัดกรองความเสี่ยงรอรับคิว (
                        <span className="font-mono tabular-nums">
                          {todayScreenings.filter((s) => s.status === 'submitted').length}
                        </span>
                        )
                      </h2>
                    </div>
                    <span className="text-xs text-slate-600 dark:text-slate-300">
                      กดรับเข้าคิวเพื่อออกบัตรคิวอัตโนมัติพร้อมส่งคำเตือนความเสี่ยงไปยังห้องตรวจ
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {todayScreenings
                      .filter((s) => s.status === 'submitted')
                      .map((scr) => (
                        <div
                          key={scr.id}
                          className="p-4 flex flex-wrap items-center justify-between gap-4"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                              <span>{scr.patientName}</span>
                              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                · HN {scr.hn}
                              </span>
                              <span
                                className={`text-xs font-semibold ${
                                  scr.riskLevel === 'high'
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : scr.riskLevel === 'moderate'
                                      ? 'text-amber-700 dark:text-amber-400'
                                      : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                ·{' '}
                                {scr.riskLevel === 'high'
                                  ? 'ความเสี่ยงสูง (เร่งด่วน)'
                                  : scr.riskLevel === 'moderate'
                                    ? 'เฝ้าระวังปานกลาง'
                                    : 'คัดกรองปกติ'}
                              </span>
                            </div>
                            <div className="text-xs text-slate-600 dark:text-slate-300">
                              บริการ: {scr.serviceType} · ระดับปวด {scr.painScore}/10
                              {scr.chiefComplaint ? ` · อาการ: ${scr.chiefComplaint}` : ''}
                            </div>
                            {scr.riskSummary && (
                              <div className="text-xs font-medium text-rose-700 dark:text-rose-400">
                                ผลคัดกรอง: {scr.riskSummary}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => handleAcceptSelfCheckin(scr)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            รับเข้าคิว {nextQueueNumber}
                          </button>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {/* Live Queue Table + Flex Preview */}
              <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6 items-start">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        คิวบริการทันตกรรมประจำวันที่ {todayDate}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        ซิงก์เรียลไทม์กับหน้าจอทีวีห้องรอตรวจและระบบแจ้งเตือน LINE OA
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowQrPosterModal(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/60 whitespace-nowrap shrink-0"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        ป้าย QR เช็กอินหน้าห้องฟัน
                      </button>
                      <button
                        type="button"
                        onClick={() => onSwitchView('tv')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                      >
                        <Monitor className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                        ดูหน้าจอทีวี
                      </button>
                    </div>
                  </div>

                  {loading && queues.length === 0 ? (
                    <div className="p-8 space-y-3">
                      <div className="h-10 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
                      <div className="h-10 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
                    </div>
                  ) : queues.length === 0 ? (
                    <div className="p-10 text-center space-y-3">
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                        ยังไม่มีคิวผู้ป่วยสำหรับวันนี้
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        ออกบัตรคิว Walk-in เช็กอินจากนัดหมาย หรือโหลดข้อมูลตัวอย่าง HOSxP เพื่อเริ่มทดสอบ
                      </p>
                      <div className="flex items-center justify-center gap-3 pt-2">
                        <button
                          type="button"
                          onClick={() => setShowQueueForm(true)}
                          className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
                        >
                          ออกบัตรคิวแรก
                        </button>
                        <button
                          type="button"
                          onClick={handleSeedDemo}
                          className="px-4 py-2 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/60"
                        >
                          โหลดข้อมูลตัวอย่าง รพ.ดอนพุด
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {queues.map((q) => {
                        const meta = QUEUE_STATUS_META[q.status];
                        return (
                          <div
                            key={q.id}
                            className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                          >
                            <div className="flex items-start gap-4 min-w-0">
                              <div className="w-16 h-12 rounded-lg bg-slate-900 dark:bg-slate-800 border border-transparent dark:border-slate-700 text-white flex items-center justify-center font-mono text-base font-bold tabular-nums shrink-0">
                                {q.queueNumber}
                              </div>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  <span>{q.patientName}</span>
                                  {q.priority === 'urgent' && (
                                    <span className="text-xs font-semibold text-rose-700 dark:text-rose-400">
                                      · เร่งด่วน
                                    </span>
                                  )}
                                  {q.priority === 'elderly' && (
                                    <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                                      · ผู้สูงอายุ
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono tabular-nums">HN {q.hn}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{q.serviceType}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{q.roomNumber}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className={meta.textClass}>{meta.label}</span>
                                </div>
                                {q.medicalAlert && (
                                  <div
                                    className={`text-[11px] font-medium mt-1 ${
                                      q.riskLevel === 'high'
                                        ? 'text-rose-700 dark:text-rose-400'
                                        : 'text-amber-700 dark:text-amber-400'
                                    }`}
                                  >
                                    คัดกรองความเสี่ยง: {q.medicalAlert}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {q.status === 'waiting' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyAction}
                                    onClick={() => handleQueueAction(q, 'calling', 'queue_calling')}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap"
                                  >
                                    <Bell className="w-3.5 h-3.5" />
                                    เรียกคิว + LINE
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyAction}
                                    onClick={() => handleQueueAction(q, 'waiting', 'queue_reminder')}
                                    className="px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/60 whitespace-nowrap"
                                  >
                                    เตือนใกล้ถึงคิว
                                  </button>
                                </>
                              )}

                              {q.status === 'calling' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyAction}
                                    onClick={() => {
                                      handleQueueAction(q, 'in_treatment');
                                      handleOpenPatientInChart(q);
                                    }}
                                    className="px-3 py-1.5 text-xs font-medium text-white bg-sky-700 rounded-lg hover:bg-sky-800 whitespace-nowrap"
                                  >
                                    เริ่มตรวจ & เปิดผังฟัน
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyAction}
                                    onClick={() => handleQueueAction(q, 'skipped')}
                                    className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                                  >
                                    ข้ามคิว
                                  </button>
                                </>
                              )}

                              {q.status === 'in_treatment' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenPatientInChart(q)}
                                    className="px-3 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/60 whitespace-nowrap"
                                  >
                                    บันทึกหัตถการ
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyAction}
                                    onClick={() => handleQueueAction(q, 'completed')}
                                    className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                                  >
                                    ตรวจเสร็จสิ้น
                                  </button>
                                </>
                              )}

                              {q.status === 'skipped' && (
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() => handleQueueAction(q, 'waiting')}
                                  className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                                >
                                  เรียกกลับมารอตรวจ
                                </button>
                              )}

                              {q.id && q.status !== 'completed' && (
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() => q.id && deleteQueueAtomic(q.id)}
                                  className="px-2.5 py-1.5 text-xs text-slate-400 dark:text-slate-500 hover:text-rose-700 dark:hover:text-rose-400"
                                >
                                  ลบ
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Right Panel: LINE Flex Preview */}
                <div className="space-y-4">
                  {latestFlexPreview ? (
                    <LineFlexPreview {...latestFlexPreview} />
                  ) : (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        ตัวอย่าง LINE OA Flex Message
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                        เมื่อเจ้าหน้าที่กดปุ่ม &ldquo;เรียกคิว + LINE&rdquo; หรือ &ldquo;เตือนใกล้ถึงคิว&rdquo; ระบบจะสร้างการ์ดแจ้งเตือน LINE Flex Message พร้อมบันทึกประวัติการส่งที่นี่
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: CLINICAL CHARTING & HOSXP HISTORY */}
          {activeTab === 'clinical' && (
            <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-6 items-start">
              {/* Patient Roster Sidebar */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">ทะเบียนผู้ป่วย HOSxP</h2>
                    <button
                      type="button"
                      onClick={() => {
                        setPForm({
                          hn: `6700${Math.floor(110 + Math.random() * 880)}`,
                          pname: 'นาย',
                          fname: '',
                          lname: '',
                          cidMasked: '',
                          pttype: 'UC',
                          allergy: 'ไม่มีประวัติแพ้ยา',
                          chronicDisease: '',
                          phone: '',
                          lineUserId: '',
                        });
                        setShowPatientModal(true);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      เพิ่มผู้ป่วย
                    </button>
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={patientSearch}
                      onChange={(e) => setPatientSearch(e.target.value)}
                      placeholder="ค้นหา HN, ชื่อ, เบอร์โทร..."
                      className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:border-teal-600 dark:focus:border-teal-500"
                    />
                  </div>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[560px] overflow-y-auto">
                  {filteredPatients.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      ไม่พบข้อมูลผู้ป่วยที่ค้นหา
                    </div>
                  ) : (
                    filteredPatients.map((p) => {
                      const active = selectedPatient?.hn === p.hn;
                      return (
                        <button
                          key={p.hn}
                          type="button"
                          onClick={() => {
                            setSelectedPatient(p);
                            setSelectedTooth('All');
                          }}
                          className={`w-full text-left px-4 py-3 transition-colors ${
                            active
                              ? 'bg-teal-50 dark:bg-teal-950/60'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {p.pname}
                              {p.fname} {p.lname}
                            </span>
                            <span className="font-mono text-[11px] text-teal-700 dark:text-teal-400 font-semibold tabular-nums shrink-0">
                              {p.hn}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                            {p.pttypeName} · {p.phone || 'ไม่ระบุเบอร์'}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Main Charting & HOSxP History */}
              <div className="space-y-6 min-w-0">
                {selectedPatient ? (
                  <>
                    {/* Patient Clinical Header */}
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <div className="text-xs font-mono text-teal-700 dark:text-teal-400 font-semibold tabular-nums">
                            HN {selectedPatient.hn} · {selectedPatient.cidMasked || 'CID: ไม่ระบุ'}
                          </div>
                          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                            {selectedPatient.pname}
                            {selectedPatient.fname} {selectedPatient.lname}
                          </h2>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap gap-2">
                            <span>สิทธิ์: {selectedPatient.pttypeName}</span>
                            <span aria-hidden="true">·</span>
                            <span>โทร: {selectedPatient.phone || '-'}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              โรคประจำตัว: {selectedPatient.chronicDisease || 'ไม่มี'}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setPForm({
                              hn: selectedPatient.hn,
                              pname: selectedPatient.pname || 'นาย',
                              fname: selectedPatient.fname,
                              lname: selectedPatient.lname,
                              cidMasked: selectedPatient.cidMasked || '',
                              pttype: selectedPatient.pttype,
                              allergy: selectedPatient.allergy || 'ไม่มีประวัติแพ้ยา',
                              chronicDisease: selectedPatient.chronicDisease || '',
                              phone: selectedPatient.phone || '',
                              lineUserId: selectedPatient.lineUserId || '',
                            });
                            setShowPatientModal(true);
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          แก้ไขทะเบียนผู้ป่วย
                        </button>
                      </div>

                      {selectedPatient.allergy &&
                        !selectedPatient.allergy.includes('ไม่มี') && (
                          <div className="border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 rounded-lg px-4 py-2.5 flex items-center gap-2 text-xs font-medium text-rose-900 dark:text-rose-200">
                            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                            <span>คำเตือนประวัติแพ้ยา (HOSxP): {selectedPatient.allergy}</span>
                          </div>
                        )}
                    </div>

                    {/* Interactive Odontogram */}
                    <OdontogramChart
                      treatments={patientTreatments}
                      selectedTooth={selectedTooth}
                      onSelectTooth={setSelectedTooth}
                    />

                    {/* Log Procedure Form */}
                    <form
                      onSubmit={handleAddTreatment}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          บันทึกหัตถการทันตกรรมใหม่ (ซี่ฟันที่เลือก:{' '}
                          <span className="font-mono text-teal-700 dark:text-teal-400">{selectedTooth}</span>)
                        </h3>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          อ้างอิงรหัสมาตรฐาน ICD-10-TM / กรมบัญชีกลาง
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                        <div className="md:col-span-2">
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            รายการหัตถการ (ICD-10-TM)
                          </label>
                          <select
                            value={txCatalogIdx}
                            onChange={(e) => {
                              const idx = Number(e.target.value);
                              setTxCatalogIdx(idx);
                              setTxFee(DENTAL_PROCEDURE_CATALOG[idx].defaultFee);
                            }}
                            className="w-full px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                          >
                            {DENTAL_PROCEDURE_CATALOG.map((item, idx) => (
                              <option key={item.tmCode} value={idx}>
                                [{item.icd10} / {item.tmCode}] {item.procedureName}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            ด้านของฟัน (Surface)
                          </label>
                          <input
                            type="text"
                            value={txSurface}
                            onChange={(e) => setTxSurface(e.target.value)}
                            placeholder="เช่น O, MO, MOD"
                            disabled={selectedTooth === 'All'}
                            className="w-full px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg font-mono disabled:bg-slate-50 dark:disabled:bg-slate-800/40 dark:disabled:text-slate-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            ค่าบริการ (บาท)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={1000000}
                            value={txFee}
                            onChange={(e) => setTxFee(Number(e.target.value))}
                            className="w-full px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg font-mono tabular-nums"
                          />
                        </div>

                        <div className="md:col-span-2">
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            ทันตแพทย์ผู้รักษา
                          </label>
                          <select
                            value={txDentist}
                            onChange={(e) => setTxDentist(e.target.value)}
                            className="w-full px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                          >
                            {DENTIST_ROSTER.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="md:col-span-2">
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            บันทึกทางคลินิก (Clinical Note)
                          </label>
                          <input
                            type="text"
                            value={txNote}
                            onChange={(e) => setTxNote(e.target.value)}
                            placeholder="รายละเอียดเพิ่มเติม / คำแนะนำผู้ป่วย..."
                            className="w-full px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg"
                          />
                        </div>
                      </div>

                      {/* Automated Inventory Deduction & Follow-up Recall Proposal */}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                        {/* Auto Stock Deduction Panel */}
                        <div className="border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 rounded-xl p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                              <Package className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                              <span>ตัดสต็อกวัสดุตามชุดหัตถการอัตโนมัติ</span>
                            </div>
                            <select
                              value={txDispenseRoom}
                              onChange={(e) => setTxDispenseRoom(e.target.value)}
                              aria-label="ห้องตรวจที่เบิกใช้วัสดุ"
                              className="px-2 py-1 text-[11px] border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200"
                            >
                              {DENTAL_ROOMS.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                          </div>

                          {matchedSupplyKit.length === 0 ? (
                            <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
                              <p>
                                ยังไม่พบรายการวัสดุที่จับคู่กับหัตถการนี้ในคลังวัสดุทันตกรรม
                              </p>
                              <button
                                type="button"
                                onClick={() => setActiveTab('inventory')}
                                className="text-teal-700 dark:text-teal-400 font-medium hover:underline"
                              >
                                ไปที่คลังวัสดุเพื่อเพิ่มหรือโหลดข้อมูลตัวอย่าง →
                              </button>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {matchedSupplyKit.map((entry) => {
                                const key = entry.item.id || entry.item.itemCode;
                                const sel = autoDeductSelection[key] || {
                                  enabled: false,
                                  qty: entry.defaultQty,
                                };
                                const insufficient = entry.item.currentQty < sel.qty;
                                return (
                                  <div
                                    key={key}
                                    className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs"
                                  >
                                    <label className="flex items-start gap-2 min-w-0 cursor-pointer flex-1">
                                      <input
                                        type="checkbox"
                                        checked={sel.enabled}
                                        disabled={entry.item.currentQty <= 0}
                                        onChange={(e) =>
                                          setAutoDeductSelection((prev) => ({
                                            ...prev,
                                            [key]: {
                                              ...sel,
                                              enabled: e.target.checked,
                                            },
                                          }))
                                        }
                                        className="mt-0.5 accent-teal-700"
                                      />
                                      <span className="min-w-0">
                                        <span className="block font-medium text-slate-900 dark:text-slate-100 truncate">
                                          {entry.item.name}
                                        </span>
                                        <span
                                          className={`text-[11px] font-mono tabular-nums ${
                                            insufficient
                                              ? 'text-rose-700 dark:text-rose-400'
                                              : 'text-slate-500 dark:text-slate-400'
                                          }`}
                                        >
                                          คงเหลือ {entry.item.currentQty} {entry.item.unit}
                                          {entry.item.currentQty <= entry.item.reorderPoint
                                            ? ' · ใกล้หมด'
                                            : ''}
                                        </span>
                                      </span>
                                    </label>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <input
                                        type="number"
                                        min={1}
                                        max={Math.max(1, entry.item.currentQty)}
                                        value={sel.qty}
                                        disabled={!sel.enabled}
                                        onChange={(e) =>
                                          setAutoDeductSelection((prev) => ({
                                            ...prev,
                                            [key]: {
                                              ...sel,
                                              qty: Math.max(1, Number(e.target.value) || 1),
                                            },
                                          }))
                                        }
                                        className="w-14 px-2 py-1 text-right font-mono tabular-nums border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded disabled:opacity-50"
                                      />
                                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                        หน่วย
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Auto Follow-up Recall Panel */}
                        <div className="border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 rounded-xl p-4 space-y-3">
                          <label className="flex items-center justify-between gap-2 cursor-pointer">
                            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                              <CalendarPlus className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                              <span>เสนอนัดติดตามผลอัตโนมัติ (Follow-up Recall)</span>
                            </span>
                            <input
                              type="checkbox"
                              checked={autoFollowUpEnabled}
                              onChange={(e) => setAutoFollowUpEnabled(e.target.checked)}
                              className="accent-teal-700"
                            />
                          </label>

                          {autoFollowUpEnabled ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                              <div>
                                <label className="block text-[11px] text-slate-600 dark:text-slate-300 mb-1">
                                  วันที่นัดติดตาม
                                </label>
                                <input
                                  type="date"
                                  min={todayDate}
                                  value={followUpDate}
                                  onChange={(e) => setFollowUpDate(e.target.value)}
                                  className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-lg font-mono"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-slate-600 dark:text-slate-300 mb-1">
                                  ช่วงเวลา
                                </label>
                                <select
                                  value={followUpSlot}
                                  onChange={(e) => setFollowUpSlot(e.target.value)}
                                  className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-lg font-mono"
                                >
                                  {TIME_SLOTS.map((slot) => (
                                    <option key={slot} value={slot}>
                                      {slot} น.
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="sm:col-span-2">
                                <label className="block text-[11px] text-slate-600 dark:text-slate-300 mb-1">
                                  บริการนัดครั้งถัดไป / เหตุผลการนัด
                                </label>
                                <input
                                  type="text"
                                  value={followUpNote}
                                  onChange={(e) => setFollowUpNote(e.target.value)}
                                  className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-lg"
                                />
                              </div>
                            </div>
                          ) : (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              ไม่ได้เปิดสร้างนัดหมายติดตามผลในครั้งนี้
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={busyAction}
                          className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors"
                        >
                          บันทึกหัตถการ ตัดสต็อก และนัดติดตามผล
                        </button>
                      </div>
                    </form>

                    {/* HOSxP History Table */}
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          ประวัติการรักษาทันตกรรม (HOSxP ovst / dtmain)
                        </h3>
                        {selectedTooth !== 'All' && (
                          <button
                            type="button"
                            onClick={() => setSelectedTooth('All')}
                            className="text-xs text-teal-700 dark:text-teal-400 font-medium hover:underline"
                          >
                            แสดงครบทุกซี่ ({patientTreatments.length})
                          </button>
                        )}
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                              <th className="py-2.5 px-4">วันที่ / VN</th>
                              <th className="py-2.5 px-4">ซี่ฟัน</th>
                              <th className="py-2.5 px-4">รหัส ICD-10 / TM</th>
                              <th className="py-2.5 px-4">หัตถการและบันทึกคลินิก</th>
                              <th className="py-2.5 px-4">ทันตแพทย์</th>
                              <th className="py-2.5 px-4">แหล่งข้อมูล</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                            {visibleTreatments.length === 0 ? (
                              <tr>
                                <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                                  ยังไม่มีประวัติการรักษาสำหรับผู้ป่วยรายนี้
                                </td>
                              </tr>
                            ) : (
                              visibleTreatments.map((t) => (
                                <tr key={t.id || t.vn} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                                  <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                                    <div className="text-slate-900 dark:text-slate-100 font-medium">{t.visitDate}</div>
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.vn}</div>
                                  </td>
                                  <td className="py-3 px-4 font-mono font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                                    {t.toothNumber || '-'}
                                    {t.surface && t.surface !== '-' ? ` (${t.surface})` : ''}
                                  </td>
                                  <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                                    {t.icd10 || '-'} / {t.tmCode || '-'}
                                  </td>
                                  <td className="py-3 px-4">
                                    <div className="font-medium text-slate-900 dark:text-slate-100">{t.procedureName}</div>
                                    {t.clinicalNote && (
                                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                        {t.clinicalNote}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                    {t.dentistName}
                                  </td>
                                  <td className="py-3 px-4 text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                    {t.source === 'hosxp_sync'
                                      ? 'HOSxP Sync'
                                      : t.source === 'csv_import'
                                      ? 'HOSxP CSV'
                                      : 'คลินิก'}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    เลือกผู้ป่วยจากรายการด้านซ้าย หรือกด &ldquo;โหลดข้อมูลตัวอย่าง HOSxP&rdquo; ด้านบน
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Patient Modal */}
          {showPatientModal && (
            <div className="fixed inset-0 z-50 bg-slate-900/40 dark:bg-slate-950/75 flex items-center justify-center p-4">
              <form
                onSubmit={handleSavePatient}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-xl w-full p-6 space-y-4"
              >
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    ข้อมูลทะเบียนผู้ป่วย (HOSxP patient)
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowPatientModal(false)}
                    className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    ปิด
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">HN</label>
                    <input
                      type="text"
                      required
                      value={pForm.hn}
                      onChange={(e) => setPForm({ ...pForm, hn: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      เลขบัตรประชาชน (แสดงแบบปิดบัง)
                    </label>
                    <input
                      type="text"
                      value={pForm.cidMasked}
                      onChange={(e) => setPForm({ ...pForm, cidMasked: e.target.value })}
                      placeholder="1-1904-XXXXX-12-3"
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">คำนำหน้า & ชื่อ</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={pForm.pname}
                        onChange={(e) => setPForm({ ...pForm, pname: e.target.value })}
                        className="w-20 px-2.5 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg"
                      />
                      <input
                        type="text"
                        required
                        value={pForm.fname}
                        onChange={(e) => setPForm({ ...pForm, fname: e.target.value })}
                        placeholder="ชื่อจริง"
                        className="flex-1 px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">นามสกุล</label>
                    <input
                      type="text"
                      required
                      value={pForm.lname}
                      onChange={(e) => setPForm({ ...pForm, lname: e.target.value })}
                      placeholder="นามสกุล"
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">สิทธิ์การรักษา</label>
                    <select
                      value={pForm.pttype}
                      onChange={(e) => setPForm({ ...pForm, pttype: e.target.value as PtTypeCode })}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      {Object.entries(PTTYPE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">เบอร์โทรศัพท์</label>
                    <input
                      type="text"
                      value={pForm.phone}
                      onChange={(e) => setPForm({ ...pForm, phone: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">ประวัติแพ้ยา</label>
                    <input
                      type="text"
                      value={pForm.allergy}
                      onChange={(e) => setPForm({ ...pForm, allergy: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">โรคประจำตัว</label>
                    <input
                      type="text"
                      value={pForm.chronicDisease}
                      onChange={(e) => setPForm({ ...pForm, chronicDisease: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      LINE User ID (สำหรับแจ้งเตือนจริง)
                    </label>
                    <input
                      type="text"
                      value={pForm.lineUserId}
                      onChange={(e) => setPForm({ ...pForm, lineUserId: e.target.value })}
                      placeholder="Uxxxxxxxxxxxxxxxx..."
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg font-mono"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowPatientModal(false)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
                  >
                    บันทึกทะเบียนผู้ป่วย
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB 3: APPOINTMENTS */}
          {activeTab === 'appointments' && (
            <AppointmentScheduleBoard
              todayDate={todayDate}
              appointments={appointments}
              patients={patients}
              apptFilter={apptFilter}
              onFilterChange={setApptFilter}
              showNewApptForm={showNewApptForm}
              onToggleNewApptForm={setShowNewApptForm}
              newAppt={newAppt}
              onNewApptChange={setNewAppt}
              busyAction={busyAction}
              onCreateAppointment={handleCreateStaffAppointment}
              onConfirmAndNotify={handleConfirmAppointmentAndNotify}
              onCheckIn={handleCheckInAppointment}
              onCancelAppointment={handleCancelAppointment}
              onUpdateAppointment={handleUpdateAppointment}
              onNotify={notify}
            />
          )}

          {/* TAB 4: HOSXP & LINE OA INTEGRATIONS */}
          {activeTab === 'integrations' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                <HosxpIntegrationPanel
                  serverStatus={serverStatus}
                  patients={patients}
                  treatments={treatments}
                  appointments={appointments}
                  csvPreview={csvPreview}
                  busyAction={busyAction}
                  onCsvFileUpload={handleCsvFileUpload}
                  onCommitCsvImport={handleCommitCsvImport}
                  onCancelCsvPreview={() => setCsvPreview(null)}
                  onDownloadCsvTemplate={handleDownloadCsvTemplate}
                  onExportAllTreatments={handleExportAllTreatments}
                  onReloadData={loadCoreData}
                  onNotify={notify}
                />

                {/* LINE OA Configuration & Status */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        สถานะระบบแจ้งเตือน LINE Official Account
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        ส่ง Flex Message ผ่านเซิร์ฟเวอร์ Proxy (เก็บ Channel Token เป็นความลับฝั่ง Server)
                      </p>
                    </div>
                    <Send className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-slate-600 dark:text-slate-300">LINE_CHANNEL_ACCESS_TOKEN</span>
                      <span
                        className={`font-medium ${
                          serverStatus?.lineMessagingConfigured
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {serverStatus?.lineMessagingConfigured
                          ? 'เชื่อมต่อแล้ว (ส่งข้อความจริง)'
                          : 'ยังไม่ตั้งค่า (ใช้โหมดจำลอง Flex Preview)'}
                      </span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-slate-600 dark:text-slate-300">LINE_CHANNEL_SECRET (Webhook)</span>
                      <span
                        className={`font-medium ${
                          serverStatus?.lineWebhookConfigured
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {serverStatus?.lineWebhookConfigured ? 'เปิดใช้งานแล้ว' : 'ยังไม่ตั้งค่า'}
                      </span>
                    </div>
                    <div className="pt-1">
                      <div className="text-slate-500 dark:text-slate-400 mb-1">Webhook Endpoint URL สำหรับ LINE Developers:</div>
                      <code className="block text-[11px] font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-2.5 py-1.5 text-slate-800 dark:text-slate-200 break-all">
                        {window.location.origin}/api/line/webhook
                      </code>
                    </div>
                  </div>

                  {userProfile.role === 'admin' && (
                    <form onSubmit={handleSaveIntegrationSettings} className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3 text-xs">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">ชื่อ LINE OA</label>
                          <input
                            type="text"
                            value={integrationSetting.lineOaName}
                            onChange={(e) =>
                              setIntegrationSetting({ ...integrationSetting, lineOaName: e.target.value })
                            }
                            className="w-full px-3 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">LINE OA ID</label>
                          <input
                            type="text"
                            value={integrationSetting.lineOaId || ''}
                            onChange={(e) =>
                              setIntegrationSetting({ ...integrationSetting, lineOaId: e.target.value })
                            }
                            className="w-full px-3 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg font-mono"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={busyAction}
                          className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-teal-700 rounded-lg hover:bg-slate-800 dark:hover:bg-teal-600"
                        >
                          บันทึกข้อมูลคลินิก
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>

              {/* LINE Notification Logs */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    ประวัติการส่งแจ้งเตือนผ่าน LINE OA
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        <th className="py-2.5 px-4">HN</th>
                        <th className="py-2.5 px-4">ผู้รับบริการ</th>
                        <th className="py-2.5 px-4">ประเภท</th>
                        <th className="py-2.5 px-4">ข้อความสรุป</th>
                        <th className="py-2.5 px-4">โหมด / สถานะ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {lineLogs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-500 dark:text-slate-400">
                            ยังไม่มีประวัติการแจ้งเตือน LINE
                          </td>
                        </tr>
                      ) : (
                        lineLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                            <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">{log.hn}</td>
                            <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                              {log.recipientName}
                            </td>
                            <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">{log.type}</td>
                            <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{log.messageSummary}</td>
                            <td className="py-2.5 px-4 whitespace-nowrap">
                              <span
                                className={
                                  log.status === 'sent'
                                    ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                    : log.status === 'simulated'
                                    ? 'text-amber-700 dark:text-amber-400 font-medium'
                                    : 'text-rose-700 dark:text-rose-400 font-medium'
                                }
                              >
                                {log.status === 'sent'
                                  ? 'ส่งผ่าน LINE API'
                                  : log.status === 'simulated'
                                  ? 'จำลอง Flex Preview'
                                  : 'ล้มเหลว'}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Admin Role Management */}
              {userProfile.role === 'admin' && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      จัดการสิทธิ์ผู้ใช้งานระบบ (Admin RBAC)
                    </h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          <th className="py-2.5 px-4">ชื่อผู้ใช้</th>
                          <th className="py-2.5 px-4">อีเมล</th>
                          <th className="py-2.5 px-4">HN ที่ผูกไว้</th>
                          <th className="py-2.5 px-4">บทบาทในระบบ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                        {allUsers.map((u) => (
                          <tr key={u.uid} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                            <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                              {u.displayName}
                            </td>
                            <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300">{u.email}</td>
                            <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300">
                              {u.linkedHn || '-'}
                            </td>
                            <td className="py-2.5 px-4">
                              <select
                                value={u.role}
                                onChange={(e) => handleRoleChange(u.uid, e.target.value as UserRole)}
                                className="px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs"
                              >
                                <option value="admin">Admin (ผู้ดูแลระบบ)</option>
                                <option value="dentist">Dentist (ทันตแพทย์)</option>
                                <option value="staff">Staff (เจ้าหน้าที่ห้องฟัน)</option>
                                <option value="patient">Patient (ผู้ป่วย)</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 5: DENTAL INVENTORY */}
          {activeTab === 'inventory' && (
            <DentalInventoryPanel
              staffDisplayName={userProfile.displayName}
              userRole={userProfile.role}
              onNotify={notify}
            />
          )}

          {/* TAB 6: DAILY REPORT */}
          {activeTab === 'reports' && (
            <DailyReportPanel
              selectedDate={reportDate}
              onDateChange={setReportDate}
              queues={queues}
              treatments={treatments}
              appointments={appointments}
              patients={patients}
              totalRegistryCounts={totalCounts}
              preparedByName={userProfile.displayName}
            />
          )}
        </main>
      </div>

      <QrCheckinPosterModal
        open={showQrPosterModal}
        onClose={() => setShowQrPosterModal(false)}
      />
    </div>
  );
};
