import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type {
  Appointment,
  AppointmentStatus,
  CheckinScreening,
  IntegrationSetting,
  InventoryItem,
  InventoryTransaction,
  InventoryTxType,
  LineNotificationLog,
  PatientRecord,
  PublicQueueBoardItem,
  QueueItem,
  QueuePriority,
  QueueStatus,
  ScreeningRiskLevel,
  TreatmentRecord,
  UserProfile,
  UserRole,
} from '../types/dental';

export function todayIsoDate(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

export function addDaysToIsoDate(baseIso: string, days: number): string {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(baseIso)
    ? new Date(`${baseIso}T12:00:00`)
    : new Date();
  parsed.setDate(parsed.getDate() + days);
  // Skip weekends cleanly if follow-up falls on Saturday/Sunday
  const dow = parsed.getDay();
  if (dow === 6) parsed.setDate(parsed.getDate() + 2);
  if (dow === 0) parsed.setDate(parsed.getDate() + 1);
  return parsed.toISOString().slice(0, 10);
}

export function maskPatientDisplayName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return parts[0] || 'ผู้รับบริการ';
  const first = parts[0];
  const lastInitial = parts[parts.length - 1].charAt(0);
  return `${first} ${lastInitial}.`.slice(0, 80);
}

export function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export async function ensureUserProfile(
  uid: string,
  email: string,
  displayName: string
): Promise<UserProfile> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const isBootstrapAdmin = email.toLowerCase() === 'banreeapp@gmail.com';
    const profile: UserProfile = {
      uid,
      email: email.slice(0, 160),
      displayName: (displayName || email.split('@')[0] || 'ผู้ใช้งาน').slice(0, 120),
      role: isBootstrapAdmin ? 'admin' : 'patient',
      linkedHn: '',
      lineUserId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    const createdSnap = await getDoc(ref);
    return (createdSnap.data() as UserProfile) || profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateOwnUserLink(
  uid: string,
  updates: { displayName?: string; linkedHn?: string; lineUserId?: string }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.displayName !== undefined) payload.displayName = updates.displayName.slice(0, 120);
    if (updates.linkedHn !== undefined) payload.linkedHn = updates.linkedHn.slice(0, 20);
    if (updates.lineUserId !== undefined) payload.lineUserId = updates.lineUserId.slice(0, 64);
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchAllUsersForAdmin(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, 'users'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateUserRoleByAdmin(targetUid: string, role: UserRole): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchPatients(role: UserRole, uid: string): Promise<PatientRecord[]> {
  const path = 'patients';
  try {
    const isStaff = role === 'admin' || role === 'dentist' || role === 'staff';
    const q = isStaff
      ? query(collection(db, 'patients'), orderBy('updatedAt', 'desc'), limit(80))
      : query(collection(db, 'patients'), where('ownerUid', '==', uid), limit(10));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PatientRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function savePatientRecord(
  patient: Omit<PatientRecord, 'createdAt' | 'updatedAt'>,
  isExisting: boolean
): Promise<void> {
  const hn = sanitizeDocId(patient.hn).slice(0, 20);
  const path = `patients/${hn}`;
  try {
    const ref = doc(db, 'patients', hn);
    if (!isExisting) {
      await setDoc(ref, {
        ...patient,
        hn,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        cidMasked: (patient.cidMasked || '').slice(0, 25),
        pname: (patient.pname || '').slice(0, 30),
        fname: patient.fname.slice(0, 80),
        lname: patient.lname.slice(0, 80),
        sex: patient.sex || 'ไม่ระบุ',
        birthDate: (patient.birthDate || '').slice(0, 20),
        pttype: patient.pttype,
        pttypeName: patient.pttypeName.slice(0, 100),
        allergy: (patient.allergy || '').slice(0, 250),
        chronicDisease: (patient.chronicDisease || '').slice(0, 250),
        phone: (patient.phone || '').slice(0, 25),
        lineUserId: (patient.lineUserId || '').slice(0, 64),
        ownerUid: (patient.ownerUid || '').slice(0, 128),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchTreatments(role: UserRole, uid: string): Promise<TreatmentRecord[]> {
  const path = 'treatments';
  try {
    const isStaff = role === 'admin' || role === 'dentist' || role === 'staff';
    const q = isStaff
      ? query(collection(db, 'treatments'), orderBy('visitDate', 'desc'), limit(120))
      : query(collection(db, 'treatments'), where('patientUid', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as TreatmentRecord) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createTreatmentRecord(
  record: Omit<TreatmentRecord, 'id' | 'createdByUid' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in');
  const id = sanitizeDocId(record.vn || `VN_${record.hn}_${Date.now()}`).slice(0, 64);
  const path = `treatments/${id}`;
  try {
    await setDoc(doc(db, 'treatments', id), {
      ...record,
      vn: sanitizeDocId(record.vn || id).slice(0, 32),
      hn: sanitizeDocId(record.hn).slice(0, 20),
      patientUid: (record.patientUid || '').slice(0, 128),
      patientName: record.patientName.slice(0, 160),
      visitDate: record.visitDate.slice(0, 20),
      visitTime: (record.visitTime || '').slice(0, 20),
      toothNumber: (record.toothNumber || '').slice(0, 20),
      surface: (record.surface || '').slice(0, 30),
      icd10: (record.icd10 || '').slice(0, 20),
      tmCode: (record.tmCode || '').slice(0, 20),
      procedureName: record.procedureName.slice(0, 160),
      dentistName: record.dentistName.slice(0, 120),
      fee: Math.max(0, Math.min(1000000, Number(record.fee || 0))),
      clinicalNote: (record.clinicalNote || '').slice(0, 500),
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function importHosxpBatch(
  patients: Array<Omit<PatientRecord, 'createdAt' | 'updatedAt'>>,
  treatments: Array<Omit<TreatmentRecord, 'id' | 'createdAt' | 'updatedAt'>>
): Promise<{ importedPatients: number; importedTreatments: number }> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in');
  const path = 'treatments';
  try {
    const batch = writeBatch(db);
    let count = 0;

    for (const p of patients.slice(0, 25)) {
      const hn = sanitizeDocId(p.hn).slice(0, 20);
      batch.set(doc(db, 'patients', hn), {
        ...p,
        hn,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      count++;
    }

    for (const t of treatments.slice(0, 40)) {
      const id = sanitizeDocId(t.vn).slice(0, 64);
      batch.set(doc(db, 'treatments', id), {
        ...t,
        vn: sanitizeDocId(t.vn).slice(0, 32),
        hn: sanitizeDocId(t.hn).slice(0, 20),
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      count++;
    }

    if (count > 0) {
      await batch.commit();
    }
    return {
      importedPatients: Math.min(patients.length, 25),
      importedTreatments: Math.min(treatments.length, 40),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchAppointments(role: UserRole, uid: string): Promise<Appointment[]> {
  const path = 'appointments';
  try {
    const isStaff = role === 'admin' || role === 'dentist' || role === 'staff';
    const q = isStaff
      ? query(collection(db, 'appointments'), orderBy('appointmentDate', 'desc'), limit(80))
      : query(collection(db, 'appointments'), where('ownerUid', '==', uid), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Appointment) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createAppointment(
  appt: Omit<Appointment, 'id' | 'ownerUid' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in');
  const id = sanitizeDocId(`APPT_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const path = `appointments/${id}`;
  try {
    await setDoc(doc(db, 'appointments', id), {
      oappId: (appt.oappId || id.slice(0, 20)).slice(0, 32),
      hn: appt.hn.slice(0, 20),
      patientName: appt.patientName.slice(0, 160),
      phone: (appt.phone || '').slice(0, 25),
      pttype: appt.pttype || 'UC',
      appointmentDate: appt.appointmentDate.slice(0, 20),
      timeSlot: appt.timeSlot.slice(0, 30),
      serviceType: appt.serviceType.slice(0, 80),
      dentistName: (appt.dentistName || 'จัดสรรตามตารางเวร').slice(0, 120),
      status: appt.status,
      lineNotified: Boolean(appt.lineNotified),
      notes: (appt.notes || '').slice(0, 400),
      ownerUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateAppointmentStatus(
  appointmentId: string,
  status: AppointmentStatus,
  extras?: { lineNotified?: boolean; dentistName?: string }
): Promise<void> {
  const path = `appointments/${appointmentId}`;
  try {
    const payload: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (extras?.lineNotified !== undefined) payload.lineNotified = extras.lineNotified;
    if (extras?.dentistName !== undefined) payload.dentistName = extras.dentistName.slice(0, 120);
    await updateDoc(doc(db, 'appointments', appointmentId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateAppointmentDetails(
  appointmentId: string,
  updates: {
    appointmentDate?: string;
    timeSlot?: string;
    serviceType?: string;
    dentistName?: string;
    notes?: string;
    oappId?: string;
    status?: AppointmentStatus;
    lineNotified?: boolean;
  }
): Promise<void> {
  const path = `appointments/${appointmentId}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.appointmentDate !== undefined) {
      payload.appointmentDate = updates.appointmentDate.slice(0, 20);
    }
    if (updates.timeSlot !== undefined) payload.timeSlot = updates.timeSlot.slice(0, 30);
    if (updates.serviceType !== undefined) payload.serviceType = updates.serviceType.slice(0, 80);
    if (updates.dentistName !== undefined) payload.dentistName = updates.dentistName.slice(0, 120);
    if (updates.notes !== undefined) payload.notes = updates.notes.slice(0, 400);
    if (updates.oappId !== undefined) payload.oappId = updates.oappId.slice(0, 32);
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.lineNotified !== undefined) payload.lineNotified = updates.lineNotified;
    await updateDoc(doc(db, 'appointments', appointmentId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function enqueuePatientAtomic(input: {
  queueNumber: string;
  queueDate: string;
  hn: string;
  patientName: string;
  patientUid?: string;
  pttype?: QueueItem['pttype'];
  serviceType: string;
  roomNumber: string;
  dentistName?: string;
  priority: QueuePriority;
  lineUserId?: string;
  riskLevel?: ScreeningRiskLevel;
  medicalAlert?: string;
}): Promise<string> {
  const id = sanitizeDocId(`Q_${input.queueDate}_${input.queueNumber}_${Date.now().toString(36)}`);
  const path = `queues/${id}`;
  try {
    const batch = writeBatch(db);
    const queuePayload: Record<string, unknown> = {
      queueNumber: input.queueNumber.slice(0, 16),
      queueDate: input.queueDate.slice(0, 20),
      hn: input.hn.slice(0, 20),
      patientName: input.patientName.slice(0, 160),
      patientUid: (input.patientUid || '').slice(0, 128),
      pttype: input.pttype || 'UC',
      serviceType: input.serviceType.slice(0, 80),
      roomNumber: input.roomNumber.slice(0, 40),
      dentistName: (input.dentistName || 'ทพ.ธนากร ศรีสุวรรณ').slice(0, 120),
      priority: input.priority,
      status: 'waiting',
      lineUserId: (input.lineUserId || '').slice(0, 64),
      lineNotified: false,
      waitMinutes: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.riskLevel) {
      queuePayload.riskLevel = input.riskLevel;
    }
    if (input.medicalAlert) {
      queuePayload.medicalAlert = input.medicalAlert.slice(0, 250);
    }
    batch.set(doc(db, 'queues', id), queuePayload);

    const publicItem: PublicQueueBoardItem = {
      queueNumber: input.queueNumber.slice(0, 16),
      queueDate: input.queueDate.slice(0, 20),
      displayName: maskPatientDisplayName(input.patientName),
      serviceType: input.serviceType.slice(0, 80),
      roomNumber: input.roomNumber.slice(0, 40),
      dentistName: (input.dentistName || 'ทพ.ธนากร ศรีสุวรรณ').slice(0, 120),
      priority: input.priority,
      status: 'waiting',
      updatedAt: serverTimestamp(),
    };
    batch.set(doc(db, 'queue_public_board', id), publicItem);

    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateQueueStatusAtomic(
  queueId: string,
  status: QueueStatus,
  updates?: { roomNumber?: string; dentistName?: string; lineNotified?: boolean; waitMinutes?: number }
): Promise<void> {
  const path = `queues/${queueId}`;
  try {
    const batch = writeBatch(db);
    const staffPayload: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    const publicPayload: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (updates?.roomNumber !== undefined) {
      staffPayload.roomNumber = updates.roomNumber.slice(0, 40);
      publicPayload.roomNumber = updates.roomNumber.slice(0, 40);
    }
    if (updates?.dentistName !== undefined) {
      staffPayload.dentistName = updates.dentistName.slice(0, 120);
      publicPayload.dentistName = updates.dentistName.slice(0, 120);
    }
    if (updates?.lineNotified !== undefined) {
      staffPayload.lineNotified = updates.lineNotified;
    }
    if (updates?.waitMinutes !== undefined) {
      staffPayload.waitMinutes = Math.max(0, Math.min(1440, Math.round(updates.waitMinutes)));
    }

    batch.update(doc(db, 'queues', queueId), staffPayload);
    batch.update(doc(db, 'queue_public_board', queueId), publicPayload);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteQueueAtomic(queueId: string): Promise<void> {
  const path = `queues/${queueId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'queues', queueId));
    batch.delete(doc(db, 'queue_public_board', queueId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function logLineNotification(
  entry: Omit<LineNotificationLog, 'id' | 'sentByUid' | 'createdAt'>
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = sanitizeDocId(`LINE_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const path = `line_notifications/${id}`;
  try {
    await setDoc(doc(db, 'line_notifications', id), {
      hn: entry.hn.slice(0, 20),
      recipientName: entry.recipientName.slice(0, 120),
      type: entry.type,
      deliveryMode: entry.deliveryMode,
      status: entry.status,
      messageSummary: entry.messageSummary.slice(0, 400),
      flexPreviewTitle: (entry.flexPreviewTitle || '').slice(0, 120),
      sentByUid: uid,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchLineLogs(): Promise<LineNotificationLog[]> {
  const path = 'line_notifications';
  try {
    const q = query(collection(db, 'line_notifications'), orderBy('createdAt', 'desc'), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as LineNotificationLog) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchIntegrationSettings(): Promise<IntegrationSetting | null> {
  const path = 'integration_settings/default';
  try {
    const snap = await getDoc(doc(db, 'integration_settings', 'default'));
    return snap.exists() ? (snap.data() as IntegrationSetting) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveIntegrationSettings(
  setting: Omit<IntegrationSetting, 'updatedByUid' | 'updatedAt'>
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in');
  const path = 'integration_settings/default';
  try {
    await setDoc(doc(db, 'integration_settings', 'default'), {
      lineOaName: setting.lineOaName.slice(0, 120),
      lineOaId: (setting.lineOaId || '').slice(0, 64),
      hosxpGatewayHost: (setting.hosxpGatewayHost || '').slice(0, 200),
      autoNotifyBeforeQueues: Math.max(1, Math.min(20, Number(setting.autoNotifyBeforeQueues) || 2)),
      workingHours: setting.workingHours.slice(0, 80),
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function getTotalCollectionCounts(): Promise<{ patients: number; treatments: number; appointments: number }> {
  try {
    const [pSnap, tSnap, aSnap] = await Promise.all([
      getCountFromServer(collection(db, 'patients')),
      getCountFromServer(collection(db, 'treatments')),
      getCountFromServer(collection(db, 'appointments')),
    ]);
    return {
      patients: pSnap.data().count,
      treatments: tSnap.data().count,
      appointments: aSnap.data().count,
    };
  } catch {
    return { patients: 0, treatments: 0, appointments: 0 };
  }
}

export async function fetchReportDataForMonth(yearMonth: string): Promise<{
  treatments: TreatmentRecord[];
  queues: QueueItem[];
  appointments: Appointment[];
}> {
  const cleanYm = /^\d{4}-\d{2}$/.test(yearMonth) ? yearMonth : todayIsoDate().slice(0, 7);
  const startDate = `${cleanYm}-01`;
  const endDate = `${cleanYm}-31`;

  try {
    const [tSnap, qSnap, aSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'treatments'),
          where('visitDate', '>=', startDate),
          where('visitDate', '<=', endDate),
          limit(500)
        )
      ),
      getDocs(
        query(
          collection(db, 'queues'),
          where('queueDate', '>=', startDate),
          where('queueDate', '<=', endDate),
          limit(500)
        )
      ),
      getDocs(
        query(
          collection(db, 'appointments'),
          where('appointmentDate', '>=', startDate),
          where('appointmentDate', '<=', endDate),
          limit(500)
        )
      ),
    ]);

    const tList = tSnap.docs.map((d) => ({ id: d.id, ...(d.data() as TreatmentRecord) }));
    tList.sort((a, b) =>
      `${b.visitDate} ${b.visitTime || ''}`.localeCompare(`${a.visitDate} ${a.visitTime || ''}`)
    );

    const qList = qSnap.docs.map((d) => ({ id: d.id, ...(d.data() as QueueItem) }));
    qList.sort((a, b) =>
      `${a.queueDate} ${a.queueNumber}`.localeCompare(`${b.queueDate} ${b.queueNumber}`)
    );

    const aList = aSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Appointment) }));
    aList.sort((a, b) =>
      `${b.appointmentDate} ${b.timeSlot}`.localeCompare(`${a.appointmentDate} ${a.timeSlot}`)
    );

    return { treatments: tList, queues: qList, appointments: aList };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'treatments');
  }
}

export async function seedDonPhutSampleData(): Promise<number> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in');
  const today = todayIsoDate();
  const batch = writeBatch(db);

  // Guarded sample seed: strictly 10 documents total
  batch.set(doc(db, 'patients', '6700101'), {
    hn: '6700101',
    cidMasked: '1-1904-XXXXX-12-8',
    pname: 'นาย',
    fname: 'สมชาย',
    lname: 'ใจดี',
    sex: 'ชาย',
    birthDate: '1984-05-14',
    pttype: 'UC',
    pttypeName: 'บัตรทอง (UC)',
    allergy: 'ไม่มีประวัติแพ้ยา',
    chronicDisease: 'ความดันโลหิตสูง',
    phone: '089-412-7781',
    lineUserId: '',
    ownerUid: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'patients', '6700102'), {
    hn: '6700102',
    cidMasked: '1-1904-XXXXX-88-4',
    pname: 'นางสาว',
    fname: 'วิไลวรรณ',
    lname: 'รักษ์ฟัน',
    sex: 'หญิง',
    birthDate: '1993-11-22',
    pttype: 'SSS',
    pttypeName: 'ประกันสังคม (SSS)',
    allergy: 'แพ้ยา Penicillin (ผื่นขึ้น)',
    chronicDisease: 'ไม่มีโรคประจำตัว',
    phone: '086-733-1904',
    lineUserId: '',
    ownerUid: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'treatments', 'VN671213001'), {
    vn: 'VN671213001',
    hn: '6700101',
    patientUid: '',
    patientName: 'นายสมชาย ใจดี',
    visitDate: today,
    visitTime: '09:10',
    toothNumber: '36',
    surface: 'MOD',
    icd10: 'K02.1',
    tmCode: '2377010',
    procedureName: 'อุดฟันด้วยวัสดุสีเหมือนฟัน (Composite Resin)',
    category: 'อุดฟัน',
    dentistName: 'ทพ.ธนากร ศรีสุวรรณ',
    pttype: 'UC',
    fee: 450,
    clinicalNote: 'กรอแต่งโพรงฟันซี่ 36 ด้าน MOD ไม่มีอาการเสียวฟัน',
    source: 'hosxp_sync',
    createdByUid: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'treatments', 'VN671213002'), {
    vn: 'VN671213002',
    hn: '6700102',
    patientUid: '',
    patientName: 'นางสาววิไลวรรณ รักษ์ฟัน',
    visitDate: today,
    visitTime: '09:45',
    toothNumber: 'All',
    surface: '-',
    icd10: 'K05.1',
    tmCode: '2330020',
    procedureName: 'ขูดหินปูนทั้งปาก (Scaling)',
    category: 'ขูดหินปูน',
    dentistName: 'ทพญ.ปิยะนุช วงศ์สุรินทร์',
    pttype: 'SSS',
    fee: 350,
    clinicalNote: 'มีหินน้ำลายบริเวณฟันหน้าล่าง แนะนำการแปรงฟันและใช้ไหมขัดฟัน',
    source: 'hosxp_sync',
    createdByUid: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'appointments', 'APPT_DEMO_01'), {
    oappId: 'OAPP67121301',
    hn: '6700101',
    patientName: 'นายสมชาย ใจดี',
    phone: '089-412-7781',
    pttype: 'UC',
    appointmentDate: today,
    timeSlot: '10:30 - 11:30',
    serviceType: 'ตรวจสุขภาพช่องปากและขูดหินปูน',
    dentistName: 'ทพ.ธนากร ศรีสุวรรณ',
    status: 'confirmed',
    lineNotified: true,
    notes: 'ผู้ป่วยยืนยันนัดผ่าน LINE OA แล้ว',
    ownerUid: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'appointments', 'APPT_DEMO_02'), {
    oappId: 'OAPP67121302',
    hn: '6700102',
    patientName: 'นางสาววิไลวรรณ รักษ์ฟัน',
    phone: '086-733-1904',
    pttype: 'SSS',
    appointmentDate: today,
    timeSlot: '13:00 - 14:00',
    serviceType: 'อุดฟัน / ตรวจฟันคุด',
    dentistName: 'ทพญ.ปิยะนุช วงศ์สุรินทร์',
    status: 'pending',
    lineNotified: false,
    notes: 'ระวังประวัติแพ้ยา Penicillin',
    ownerUid: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'queues', `Q_DEMO_${today}_1`), {
    queueNumber: 'D001',
    queueDate: today,
    hn: '6700101',
    patientName: 'นายสมชาย ใจดี',
    patientUid: '',
    pttype: 'UC',
    serviceType: 'อุดฟัน / ตรวจฟัน',
    roomNumber: 'ห้องตรวจ 1',
    dentistName: 'ทพ.ธนากร ศรีสุวรรณ',
    priority: 'normal',
    status: 'calling',
    lineUserId: '',
    lineNotified: true,
    waitMinutes: 12,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'queue_public_board', `Q_DEMO_${today}_1`), {
    queueNumber: 'D001',
    queueDate: today,
    displayName: 'นายสมชาย จ.',
    serviceType: 'อุดฟัน / ตรวจฟัน',
    roomNumber: 'ห้องตรวจ 1',
    dentistName: 'ทพ.ธนากร ศรีสุวรรณ',
    priority: 'normal',
    status: 'calling',
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'queues', `Q_DEMO_${today}_2`), {
    queueNumber: 'D002',
    queueDate: today,
    hn: '6700102',
    patientName: 'นางสาววิไลวรรณ รักษ์ฟัน',
    patientUid: '',
    pttype: 'SSS',
    serviceType: 'ขูดหินปูน',
    roomNumber: 'ห้องตรวจ 2',
    dentistName: 'ทพญ.ปิยะนุช วงศ์สุรินทร์',
    priority: 'normal',
    status: 'waiting',
    lineUserId: '',
    lineNotified: false,
    waitMinutes: 8,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'queue_public_board', `Q_DEMO_${today}_2`), {
    queueNumber: 'D002',
    queueDate: today,
    displayName: 'นางสาววิไลวรรณ ร.',
    serviceType: 'ขูดหินปูน',
    roomNumber: 'ห้องตรวจ 2',
    dentistName: 'ทพญ.ปิยะนุช วงศ์สุรินทร์',
    priority: 'normal',
    status: 'waiting',
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
  return 10;
}

export async function clearSingleQueueItem(id: string) {
  await deleteDoc(doc(db, 'queues', id)).catch(() => undefined);
}

export async function fetchDentalInventory(): Promise<InventoryItem[]> {
  const path = 'dental_inventory';
  try {
    const q = query(collection(db, 'dental_inventory'), orderBy('itemCode', 'asc'), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as InventoryItem) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchInventoryTransactions(txDate?: string): Promise<InventoryTransaction[]> {
  const path = 'inventory_transactions';
  try {
    const q = txDate
      ? query(collection(db, 'inventory_transactions'), where('txDate', '==', txDate), limit(150))
      : query(
          collection(db, 'inventory_transactions'),
          orderBy('createdAt', 'desc'),
          limit(120)
        );
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as InventoryTransaction) }));
    list.sort((a, b) =>
      `${b.txDate} ${b.txTime || ''}`.localeCompare(`${a.txDate} ${a.txTime || ''}`)
    );
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveInventoryItem(
  input: Omit<InventoryItem, 'id' | 'updatedByUid' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in');
  const cleanCode = sanitizeDocId(input.itemCode).slice(0, 32);
  const id = existingId ? sanitizeDocId(existingId).slice(0, 120) : cleanCode;
  const path = `dental_inventory/${id}`;

  const payload = {
    itemCode: cleanCode,
    name: input.name.trim().slice(0, 160),
    category: input.category,
    unit: input.unit.trim().slice(0, 30),
    currentQty: Math.max(0, Math.min(1000000, Number(input.currentQty) || 0)),
    reorderPoint: Math.max(0, Math.min(100000, Number(input.reorderPoint) || 0)),
    unitCost: Math.max(0, Math.min(1000000, Number(input.unitCost) || 0)),
    lotNumber: (input.lotNumber || '').trim().slice(0, 40),
    expiryDate: (input.expiryDate || '').trim().slice(0, 20),
    storageLocation: (input.storageLocation || '').trim().slice(0, 80),
    updatedByUid: uid,
    updatedAt: serverTimestamp(),
  };

  try {
    const ref = doc(db, 'dental_inventory', id);
    if (existingId) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteInventoryItem(itemId: string): Promise<void> {
  const path = `dental_inventory/${itemId}`;
  try {
    await deleteDoc(doc(db, 'dental_inventory', itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function recordInventoryTransactionAtomic(input: {
  itemId: string;
  txType: InventoryTxType;
  quantity: number;
  txDate: string;
  txTime?: string;
  departmentRoom: string;
  requestedBy: string;
  referenceDoc?: string;
  note?: string;
}): Promise<{ balanceBefore: number; balanceAfter: number; txId: string }> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in');

  const safeItemId = sanitizeDocId(input.itemId).slice(0, 120);
  const txId = sanitizeDocId(`INVTX_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const itemRef = doc(db, 'dental_inventory', safeItemId);
  const txRef = doc(db, 'inventory_transactions', txId);

  try {
    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(itemRef);
      if (!snap.exists()) {
        throw new Error('ไม่พบรายการวัสดุ/เครื่องมือในระบบคลัง');
      }
      const item = snap.data() as InventoryItem;
      const balanceBefore = Math.max(0, Number(item.currentQty) || 0);
      const qtyInput = Math.max(0, Math.min(1000000, Number(input.quantity) || 0));

      let balanceAfter = balanceBefore;
      let loggedQty = qtyInput;

      if (input.txType === 'withdraw') {
        if (qtyInput <= 0) {
          throw new Error('กรุณาระบุจำนวนที่ต้องการเบิกมากกว่า 0');
        }
        if (qtyInput > balanceBefore) {
          throw new Error(
            `จำนวนเบิก (${qtyInput} ${item.unit}) เกินยอดคงเหลือปัจจุบัน (${balanceBefore} ${item.unit})`
          );
        }
        balanceAfter = balanceBefore - qtyInput;
      } else if (input.txType === 'restock') {
        if (qtyInput <= 0) {
          throw new Error('กรุณาระบุจำนวนที่รับเข้าคลังมากกว่า 0');
        }
        balanceAfter = Math.min(1000000, balanceBefore + qtyInput);
      } else {
        balanceAfter = Math.max(0, Math.min(1000000, qtyInput));
        loggedQty = Math.abs(balanceAfter - balanceBefore);
      }

      tx.update(itemRef, {
        currentQty: balanceAfter,
        updatedByUid: uid,
        updatedAt: serverTimestamp(),
      });

      tx.set(txRef, {
        itemId: safeItemId,
        itemCode: item.itemCode.slice(0, 32),
        itemName: item.name.slice(0, 160),
        txType: input.txType,
        quantity: loggedQty,
        unit: item.unit.slice(0, 30),
        balanceBefore,
        balanceAfter,
        txDate: input.txDate.slice(0, 20),
        txTime: (input.txTime || new Date().toTimeString().slice(0, 5)).slice(0, 20),
        departmentRoom: input.departmentRoom.trim().slice(0, 60) || 'ห้องตรวจ 1',
        requestedBy: input.requestedBy.trim().slice(0, 120),
        referenceDoc: (input.referenceDoc || '').trim().slice(0, 60),
        note: (input.note || '').trim().slice(0, 300),
        recordedByUid: uid,
        createdAt: serverTimestamp(),
      });

      return { balanceBefore, balanceAfter, txId };
    });

    return result;
  } catch (err) {
    if (err instanceof Error && !err.message.toLowerCase().includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `inventory_transactions/${txId}`);
  }
}

export async function seedDentalInventorySample(): Promise<number> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in');

  const batch = writeBatch(db);
  const samples: Array<Omit<InventoryItem, 'id' | 'updatedByUid' | 'createdAt' | 'updatedAt'>> = [
    {
      itemCode: 'MAT-COMP-A2',
      name: 'วัสดุอุดฟัน Composite Resin (Shade A2)',
      category: 'วัสดุอุดฟัน',
      unit: 'หลอด',
      currentQty: 4,
      reorderPoint: 6,
      unitCost: 850,
      lotNumber: 'LOT-26A2-09',
      expiryDate: '2027-08-31',
      storageLocation: 'ตู้เวชภัณฑ์ ห้องตรวจ 1',
    },
    {
      itemCode: 'MED-LIDO-2',
      name: 'ยาชาเฉพาะที่ Lidocaine 2% c Epinephrine 1:100,000',
      category: 'ยาชาและเวชภัณฑ์',
      unit: 'กล่อง (50 หลอด)',
      currentQty: 2,
      reorderPoint: 3,
      unitCost: 620,
      lotNumber: 'LOT-26LD-14',
      expiryDate: '2027-02-15',
      storageLocation: 'ห้องคลังทันตกรรม รพ.ดอนพุด',
    },
    {
      itemCode: 'MAT-GI-01',
      name: 'Glass Ionomer Cement (สำหรับอุดฟันและซีเมนต์ยึด)',
      category: 'วัสดุอุดฟัน',
      unit: 'ชุด',
      currentQty: 9,
      reorderPoint: 4,
      unitCost: 1150,
      lotNumber: 'LOT-26GI-03',
      expiryDate: '2028-01-30',
      storageLocation: 'ตู้เวชภัณฑ์ ห้องตรวจ 2',
    },
    {
      itemCode: 'PPE-GLOVE-M',
      name: 'ถุงมือตรวจโรคชนิดไม่มีแป้ง (Size M)',
      category: 'วัสดุพิมพ์ปากและป้องกัน',
      unit: 'กล่อง (100 ชิ้น)',
      currentQty: 18,
      reorderPoint: 10,
      unitCost: 145,
      lotNumber: 'LOT-26GL-41',
      expiryDate: '2028-06-30',
      storageLocation: 'ห้องคลังทันตกรรม รพ.ดอนพุด',
    },
    {
      itemCode: 'MED-CHX-012',
      name: 'น้ำยาบ้วนปาก Chlorhexidine 0.12% (1,000 ml)',
      category: 'ยาชาและเวชภัณฑ์',
      unit: 'ขวด',
      currentQty: 14,
      reorderPoint: 6,
      unitCost: 180,
      lotNumber: 'LOT-26CH-05',
      expiryDate: '2027-11-20',
      storageLocation: 'ตู้เวชภัณฑ์ ห้องตรวจ 1',
    },
    {
      itemCode: 'CSSD-POUCH-M',
      name: 'ซองพลาสติกปราศจากเชื้อ Autoclave Pouch (กลาง)',
      category: 'อุปกรณ์ปลอดเชื้อ (CSSD)',
      unit: 'ม้วน',
      currentQty: 3,
      reorderPoint: 3,
      unitCost: 420,
      lotNumber: 'LOT-26CS-11',
      expiryDate: '2029-03-01',
      storageLocation: 'หน่วยจ่ายกลางปลอดเชื้อ (CSSD)',
    },
    {
      itemCode: 'INST-SCALER-G1',
      name: 'หัวขูดหินปูนอัลตราโซนิก (Ultrasonic Scaler Tip G1)',
      category: 'เครื่องมือทันตกรรม',
      unit: 'ชิ้น',
      currentQty: 12,
      reorderPoint: 5,
      unitCost: 480,
      lotNumber: 'LOT-26SC-02',
      expiryDate: '',
      storageLocation: 'หน่วยจ่ายกลางปลอดเชื้อ (CSSD)',
    },
    {
      itemCode: 'MAT-ETCH-37',
      name: 'น้ำยากัดผิวฟัน Phosphoric Acid 37% Gel',
      category: 'วัสดุอุดฟัน',
      unit: 'เข็ม (Syringe)',
      currentQty: 0,
      reorderPoint: 5,
      unitCost: 190,
      lotNumber: 'LOT-26ET-07',
      expiryDate: '2027-04-30',
      storageLocation: 'ตู้เวชภัณฑ์ ห้องตรวจ 1',
    },
  ];

  for (const item of samples) {
    batch.set(doc(db, 'dental_inventory', item.itemCode), {
      ...item,
      updatedByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
  return samples.length;
}

export function evaluateScreeningRisk(input: {
  painScore: number;
  hasDrugAllergy: boolean;
  allergyDetail?: string;
  takesAnticoagulant: boolean;
  hasUncontrolledChronic: boolean;
  isPregnant: boolean;
  hasFeverOrSwelling: boolean;
}): { riskLevel: ScreeningRiskLevel; riskSummary: string } {
  const flags: string[] = [];
  if (input.hasFeverOrSwelling) flags.push('มีไข้/บวม/กลืนลำบาก');
  if (input.takesAnticoagulant) flags.push('ทานยาละลายลิ่มเลือด');
  if (input.hasDrugAllergy) {
    flags.push(
      input.allergyDetail?.trim()
        ? `แพ้ยา: ${input.allergyDetail.trim()}`
        : 'มีประวัติแพ้ยา/แพ้ยาชา'
    );
  }
  if (input.hasUncontrolledChronic) flags.push('มีโรคประจำตัวเรื้อรัง');
  if (input.isPregnant) flags.push('ตั้งครรภ์');
  if (input.painScore >= 7) flags.push(`ปวดระดับ ${input.painScore}/10`);

  const riskLevel: ScreeningRiskLevel =
    input.hasFeverOrSwelling ||
    input.takesAnticoagulant ||
    input.hasDrugAllergy ||
    input.painScore >= 8
      ? 'high'
      : input.hasUncontrolledChronic || input.isPregnant || input.painScore >= 5
        ? 'moderate'
        : 'low';

  const riskSummary =
    flags.length > 0
      ? flags.join(' · ').slice(0, 250)
      : `คัดกรองปกติ (ระดับปวด ${input.painScore}/10)`;

  return { riskLevel, riskSummary };
}

export async function submitCheckinScreening(
  input: Omit<
    CheckinScreening,
    'id' | 'ownerUid' | 'riskLevel' | 'riskSummary' | 'status' | 'createdAt' | 'updatedAt'
  >
): Promise<CheckinScreening> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('กรุณาเข้าสู่ระบบก่อนทำการเช็กอิน');

  const id = sanitizeDocId(`CHK_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const path = `checkin_screenings/${id}`;
  const { riskLevel, riskSummary } = evaluateScreeningRisk(input);

  const payload = {
    screeningDate: input.screeningDate.slice(0, 20),
    hn: (input.hn.trim() || 'NEW').slice(0, 20),
    patientName: input.patientName.trim().slice(0, 160),
    phone: (input.phone || '').trim().slice(0, 25),
    pttype: input.pttype || 'UC',
    appointmentId: (input.appointmentId || '').slice(0, 128),
    serviceType: input.serviceType.slice(0, 80),
    chiefComplaint: (input.chiefComplaint || '').trim().slice(0, 300),
    painScore: Math.max(0, Math.min(10, Math.round(input.painScore || 0))),
    hasDrugAllergy: Boolean(input.hasDrugAllergy),
    allergyDetail: (input.allergyDetail || '').trim().slice(0, 200),
    takesAnticoagulant: Boolean(input.takesAnticoagulant),
    hasUncontrolledChronic: Boolean(input.hasUncontrolledChronic),
    isPregnant: Boolean(input.isPregnant),
    hasFeverOrSwelling: Boolean(input.hasFeverOrSwelling),
    riskLevel,
    riskSummary,
    status: 'submitted' as const,
    ownerUid: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'checkin_screenings', id), payload);
    return {
      id,
      ...payload,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchMyCheckinScreenings(uid: string): Promise<CheckinScreening[]> {
  const path = 'checkin_screenings';
  try {
    const q = query(
      collection(db, 'checkin_screenings'),
      where('ownerUid', '==', uid),
      limit(20)
    );
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as CheckinScreening) }));
    list.sort((a, b) => b.screeningDate.localeCompare(a.screeningDate));
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function markCheckinScreeningQueued(
  screeningId: string,
  queueNumber: string,
  assignedRoom: string
): Promise<void> {
  const path = `checkin_screenings/${screeningId}`;
  try {
    await updateDoc(doc(db, 'checkin_screenings', screeningId), {
      status: 'queued',
      assignedQueueNumber: queueNumber.slice(0, 16),
      assignedRoom: assignedRoom.slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

