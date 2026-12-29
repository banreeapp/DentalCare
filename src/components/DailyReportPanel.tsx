import React from 'react';
import {
  AlertCircle,
  BarChart3,
  Calendar,
  Download,
  FileSpreadsheet,
  Printer,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import {
  DENTIST_ROSTER,
  PTTYPE_LABELS,
  type Appointment,
  type PatientRecord,
  type PtTypeCode,
  type QueueItem,
  type TreatmentCategory,
  type TreatmentRecord,
} from '../types/dental';
import { fetchReportDataForMonth, todayIsoDate } from '../lib/dentalService';
import { exportExecutiveDailySummaryCsv, exportTreatmentsToCsv } from '../lib/hosxpCsv';
import { ExecutiveReportPrintModal } from './ExecutiveReportPrintModal';
import { NhsoClaimExportPanel } from './NhsoClaimExportPanel';

interface DailyReportPanelProps {
  selectedDate: string;
  onDateChange: (date: string) => void;
  queues: QueueItem[];
  treatments: TreatmentRecord[];
  appointments: Appointment[];
  patients?: PatientRecord[];
  totalRegistryCounts: { patients: number; treatments: number; appointments: number };
  preparedByName?: string;
}

const CATEGORIES: TreatmentCategory[] = [
  'ตรวจฟัน',
  'ขูดหินปูน',
  'อุดฟัน',
  'ถอนฟัน',
  'รักษารากฟัน',
  'ทันตกรรมป้องกัน',
  'อื่นๆ',
];

const PTTYPES: PtTypeCode[] = ['UC', 'SSS', 'OFC', 'SELF', 'OTHER'];

const THAI_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

function formatThaiMonth(yearMonth: string): string {
  const [yStr, mStr] = yearMonth.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return yearMonth;
  return `${THAI_MONTHS[m - 1]} ${y + 543}`;
}

function formatThaiShortDate(isoDate: string): string {
  const [yStr, mStr, dStr] = isoDate.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!y || !m || !d || m < 1 || m > 12) return isoDate;
  return `${d} ${THAI_MONTHS[m - 1]} ${y + 543}`;
}

function getCalendarDaysInMonth(yearMonth: string): string[] {
  const [yStr, mStr] = yearMonth.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!year || !month || month < 1 || month > 12) return [];
  const totalDays = new Date(year, month, 0).getDate();
  const days: string[] = [];
  for (let day = 1; day <= totalDays; day += 1) {
    days.push(`${yStr}-${mStr}-${String(day).padStart(2, '0')}`);
  }
  return days;
}

function mergeByKey<T>(primary: T[], secondary: T[], getKey: (item: T) => string): T[] {
  const map = new Map<string, T>();
  for (const item of secondary) {
    map.set(getKey(item), item);
  }
  for (const item of primary) {
    map.set(getKey(item), item);
  }
  return Array.from(map.values());
}

function classifyDentalDiseaseGroup(t: TreatmentRecord): { codePrefix: string; label: string } {
  const icd = (t.icd10 || '').trim().toUpperCase();
  if (icd.startsWith('K02')) return { codePrefix: 'K02', label: 'โรคฟันผุ (Dental Caries)' };
  if (icd.startsWith('K05')) return { codePrefix: 'K05', label: 'เหงือกอักเสบและปริทันต์ (Periodontal)' };
  if (icd.startsWith('K04')) {
    return { codePrefix: 'K04', label: 'โรคเนื้อเยื่อในฟันและปลายรากฟัน (Pulp & Periapical)' };
  }
  if (icd.startsWith('K01')) return { codePrefix: 'K01', label: 'ฟันคุดและฟันฝัง (Impacted Teeth)' };
  if (icd.startsWith('Z01') || icd.startsWith('Z29') || icd.startsWith('Z0')) {
    return { codePrefix: 'Z01/Z29', label: 'ตรวจช่องปากและทันตกรรมป้องกัน' };
  }
  if (
    icd.startsWith('K00') ||
    icd.startsWith('K03') ||
    icd.startsWith('K06') ||
    icd.startsWith('K07') ||
    icd.startsWith('K08')
  ) {
    return { codePrefix: icd.slice(0, 3), label: 'ความผิดปกติของฟันและเนื้อเยื่อช่องปาก' };
  }
  if (icd) {
    return { codePrefix: icd.slice(0, 3), label: `กลุ่มโรคทันตกรรม (${icd.slice(0, 3)})` };
  }
  if (t.category === 'อุดฟัน') return { codePrefix: 'K02', label: 'โรคฟันผุ (Dental Caries)' };
  if (t.category === 'ขูดหินปูน') {
    return { codePrefix: 'K05', label: 'เหงือกอักเสบและปริทันต์ (Periodontal)' };
  }
  if (t.category === 'รักษารากฟัน' || t.category === 'ถอนฟัน') {
    return { codePrefix: 'K04', label: 'โรคเนื้อเยื่อในฟันและปลายรากฟัน (Pulp & Periapical)' };
  }
  if (t.category === 'ตรวจฟัน' || t.category === 'ทันตกรรมป้องกัน') {
    return { codePrefix: 'Z01/Z29', label: 'ตรวจช่องปากและทันตกรรมป้องกัน' };
  }
  return { codePrefix: 'OTHER', label: 'กลุ่มรหัสโรคทันตกรรมอื่นๆ' };
}

export const DailyReportPanel: React.FC<DailyReportPanelProps> = ({
  selectedDate,
  onDateChange,
  queues,
  treatments,
  appointments,
  patients = [],
  totalRegistryCounts,
  preparedByName = 'หัวหน้ากลุ่มงานทันตกรรม',
}) => {
  const [todayDate] = React.useState(() => todayIsoDate());
  const [reportMode, setReportMode] = React.useState<'daily' | 'monthly'>('daily');
  const [reportSection, setReportSection] = React.useState<'overview' | 'nhso43'>('overview');
  const [selectedMonth, setSelectedMonth] = React.useState(() => selectedDate.slice(0, 7));
  const [dentistFilter, setDentistFilter] = React.useState<string>('all');
  const [ledgerSearch, setLedgerSearch] = React.useState('');
  const [chartMetric, setChartMetric] = React.useState<'visits' | 'fee' | 'queues'>('visits');
  const [icdChartMetric, setIcdChartMetric] = React.useState<'count' | 'fee'>('count');
  const [monthlyTableView, setMonthlyTableView] = React.useState<'daily_summary' | 'treatments'>(
    'daily_summary'
  );
  const [inspectedDay, setInspectedDay] = React.useState<string | null>(null);
  const [showExecutivePrint, setShowExecutivePrint] = React.useState(false);

  const [monthPayload, setMonthPayload] = React.useState<{
    yearMonth: string;
    treatments: TreatmentRecord[];
    queues: QueueItem[];
    appointments: Appointment[];
  } | null>(null);
  const [loadingMonth, setLoadingMonth] = React.useState(false);
  const [loadError, setLoadError] = React.useState('');

  React.useEffect(() => {
    const nextYm = selectedDate.slice(0, 7);
    if (nextYm && nextYm !== selectedMonth) {
      setSelectedMonth(nextYm);
    }
  }, [selectedDate, selectedMonth]);

  const loadMonthData = React.useCallback(async (ym: string) => {
    setLoadingMonth(true);
    setLoadError('');
    try {
      const data = await fetchReportDataForMonth(ym);
      setMonthPayload({
        yearMonth: ym,
        ...data,
      });
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลรายงานประจำเดือนได้'
      );
    } finally {
      setLoadingMonth(false);
    }
  }, []);

  React.useEffect(() => {
    loadMonthData(selectedMonth);
  }, [selectedMonth, loadMonthData]);

  // Merge month query results with live props so today's onSnapshot queues & newly added items reflect immediately
  const combinedTreatments = React.useMemo(() => {
    const monthList = monthPayload?.yearMonth === selectedMonth ? monthPayload.treatments : [];
    const merged = mergeByKey(
      treatments,
      monthList,
      (t) => t.id || t.vn || `${t.hn}_${t.visitDate}_${t.visitTime || ''}`
    );
    return merged.filter((t) =>
      reportMode === 'daily'
        ? t.visitDate === selectedDate
        : t.visitDate.startsWith(selectedMonth)
    );
  }, [treatments, monthPayload, selectedMonth, reportMode, selectedDate]);

  const combinedQueues = React.useMemo(() => {
    const monthList = monthPayload?.yearMonth === selectedMonth ? monthPayload.queues : [];
    const merged = mergeByKey(
      queues,
      monthList,
      (q) => q.id || `${q.queueDate}_${q.queueNumber}_${q.hn}`
    );
    return merged.filter((q) =>
      reportMode === 'daily'
        ? q.queueDate === selectedDate
        : q.queueDate.startsWith(selectedMonth)
    );
  }, [queues, monthPayload, selectedMonth, reportMode, selectedDate]);

  const combinedAppointments = React.useMemo(() => {
    const monthList = monthPayload?.yearMonth === selectedMonth ? monthPayload.appointments : [];
    const merged = mergeByKey(
      appointments,
      monthList,
      (a) => a.id || a.oappId || `${a.appointmentDate}_${a.hn}_${a.timeSlot}`
    );
    return merged.filter((a) =>
      reportMode === 'daily'
        ? a.appointmentDate === selectedDate
        : a.appointmentDate.startsWith(selectedMonth)
    );
  }, [appointments, monthPayload, selectedMonth, reportMode, selectedDate]);

  const availableDentists = React.useMemo(() => {
    const set = new Set<string>(DENTIST_ROSTER);
    for (const t of combinedTreatments) {
      if (t.dentistName) set.add(t.dentistName);
    }
    return Array.from(set);
  }, [combinedTreatments]);

  const scopedTreatments = React.useMemo(() => {
    if (dentistFilter === 'all') return combinedTreatments;
    return combinedTreatments.filter((t) => t.dentistName === dentistFilter);
  }, [combinedTreatments, dentistFilter]);

  const scopedQueues = React.useMemo(() => {
    if (dentistFilter === 'all') return combinedQueues;
    return combinedQueues.filter((q) => q.dentistName === dentistFilter);
  }, [combinedQueues, dentistFilter]);

  const scopedAppointments = React.useMemo(() => {
    if (dentistFilter === 'all') return combinedAppointments;
    return combinedAppointments.filter(
      (a) => !a.dentistName || a.dentistName === dentistFilter || a.dentistName === 'จัดสรรตามตารางเวร'
    );
  }, [combinedAppointments, dentistFilter]);

  const stats = React.useMemo(() => {
    const totalVisits = scopedTreatments.length;
    const uniquePatients = new Set(scopedTreatments.map((t) => t.hn).filter(Boolean)).size;
    const waitingCount = scopedQueues.filter(
      (q) => q.status === 'waiting' || q.status === 'calling' || q.status === 'in_treatment'
    ).length;
    const completedQueues = scopedQueues.filter((q) => q.status === 'completed').length;
    const skippedQueues = scopedQueues.filter((q) => q.status === 'skipped').length;
    const totalRevenue = scopedTreatments.reduce((acc, t) => acc + (Number(t.fee) || 0), 0);
    const avgFeePerVisit = totalVisits > 0 ? Math.round(totalRevenue / totalVisits) : 0;
    const avgWait =
      scopedQueues.length > 0
        ? Math.round(
            scopedQueues.reduce((acc, q) => acc + (Number(q.waitMinutes) || 0), 0) /
              scopedQueues.length
          )
        : 0;

    const apptCompletedOrConfirmed = scopedAppointments.filter(
      (a) => a.status === 'confirmed' || a.status === 'checked_in' || a.status === 'completed'
    ).length;
    const apptCancelled = scopedAppointments.filter((a) => a.status === 'cancelled').length;

    const byCategory = CATEGORIES.map((cat) => {
      const items = scopedTreatments.filter((t) => t.category === cat);
      return {
        category: cat,
        count: items.length,
        sharePct: totalVisits > 0 ? Math.round((items.length / totalVisits) * 100) : 0,
        fee: items.reduce((sum, i) => sum + (Number(i.fee) || 0), 0),
      };
    });

    const byPttype = PTTYPES.map((pt) => {
      const items = scopedTreatments.filter((t) => t.pttype === pt);
      return {
        code: pt,
        label: PTTYPE_LABELS[pt],
        count: items.length,
        sharePct: totalVisits > 0 ? Math.round((items.length / totalVisits) * 100) : 0,
        fee: items.reduce((sum, i) => sum + (Number(i.fee) || 0), 0),
      };
    });

    const dentistMap = new Map<string, { visits: number; fee: number; hns: Set<string> }>();
    for (const t of scopedTreatments) {
      const prev = dentistMap.get(t.dentistName) || {
        visits: 0,
        fee: 0,
        hns: new Set<string>(),
      };
      prev.visits += 1;
      prev.fee += Number(t.fee) || 0;
      if (t.hn) prev.hns.add(t.hn);
      dentistMap.set(t.dentistName, prev);
    }

    const diseaseGroupMap = new Map<
      string,
      { codePrefix: string; label: string; count: number; fee: number; hns: Set<string> }
    >();
    const icdTmMap = new Map<
      string,
      {
        key: string;
        icd10: string;
        tmCode: string;
        procedureName: string;
        category: TreatmentCategory;
        count: number;
        fee: number;
        hns: Set<string>;
        filterToken: string;
      }
    >();

    for (const t of scopedTreatments) {
      const grp = classifyDentalDiseaseGroup(t);
      const prevGrp = diseaseGroupMap.get(grp.codePrefix) || {
        codePrefix: grp.codePrefix,
        label: grp.label,
        count: 0,
        fee: 0,
        hns: new Set<string>(),
      };
      prevGrp.count += 1;
      prevGrp.fee += Number(t.fee) || 0;
      if (t.hn) prevGrp.hns.add(t.hn);
      diseaseGroupMap.set(grp.codePrefix, prevGrp);

      const cleanIcd = (t.icd10 || '').trim().toUpperCase();
      const cleanTm = (t.tmCode || '').trim().toUpperCase();
      const codeKey =
        cleanIcd || cleanTm ? `${cleanIcd || '-'}|${cleanTm || '-'}` : `PROC|${t.procedureName}`;
      const prevCode = icdTmMap.get(codeKey) || {
        key: codeKey,
        icd10: cleanIcd || '-',
        tmCode: cleanTm || '-',
        procedureName: t.procedureName,
        category: t.category,
        count: 0,
        fee: 0,
        hns: new Set<string>(),
        filterToken: cleanIcd || cleanTm || t.procedureName,
      };
      prevCode.count += 1;
      prevCode.fee += Number(t.fee) || 0;
      if (t.hn) prevCode.hns.add(t.hn);
      icdTmMap.set(codeKey, prevCode);
    }

    const activeServiceDays = new Set([
      ...scopedTreatments.map((t) => t.visitDate),
      ...scopedQueues.map((q) => q.queueDate),
    ]).size;

    const avgVisitsPerDay =
      activeServiceDays > 0 ? (totalVisits / activeServiceDays).toFixed(1) : '0.0';

    return {
      totalVisits,
      uniquePatients,
      waitingCount,
      completedQueues,
      skippedQueues,
      totalRevenue,
      avgFeePerVisit,
      avgWait,
      apptCompletedOrConfirmed,
      apptCancelled,
      activeServiceDays,
      avgVisitsPerDay,
      byCategory,
      byPttype,
      byDentist: Array.from(dentistMap.entries())
        .map(([name, info]) => ({
          name,
          visits: info.visits,
          uniqueHn: info.hns.size,
          fee: info.fee,
          sharePct: totalVisits > 0 ? Math.round((info.visits / totalVisits) * 100) : 0,
        }))
        .sort((a, b) => b.visits - a.visits),
      byDiseaseGroup: Array.from(diseaseGroupMap.values()).map((g) => ({
        codePrefix: g.codePrefix,
        label: g.label,
        count: g.count,
        uniqueHn: g.hns.size,
        fee: g.fee,
        sharePct: totalVisits > 0 ? Math.round((g.count / totalVisits) * 100) : 0,
      })),
      byIcdTmCodes: Array.from(icdTmMap.values()).map((c) => ({
        key: c.key,
        icd10: c.icd10,
        tmCode: c.tmCode,
        procedureName: c.procedureName,
        category: c.category,
        count: c.count,
        uniqueHn: c.hns.size,
        fee: c.fee,
        sharePct: totalVisits > 0 ? Math.round((c.count / totalVisits) * 100) : 0,
        filterToken: c.filterToken,
      })),
    };
  }, [scopedTreatments, scopedQueues, scopedAppointments]);

  const monthlyDailyBreakdown = React.useMemo(() => {
    if (reportMode !== 'monthly') return [];
    const days = getCalendarDaysInMonth(selectedMonth);
    return days.map((dateStr) => {
      const dayTxs = scopedTreatments.filter((t) => t.visitDate === dateStr);
      const dayQueues = scopedQueues.filter((q) => q.queueDate === dateStr);
      const dayAppts = scopedAppointments.filter((a) => a.appointmentDate === dateStr);
      const revenue = dayTxs.reduce((sum, t) => sum + (Number(t.fee) || 0), 0);
      const uniqueHn = new Set(dayTxs.map((t) => t.hn).filter(Boolean)).size;
      const completedQ = dayQueues.filter((q) => q.status === 'completed').length;
      const dayOfWeek = new Date(`${dateStr}T00:00:00`).getDay();
      return {
        date: dateStr,
        dayNumber: Number(dateStr.slice(8, 10)),
        isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
        visits: dayTxs.length,
        uniqueHn,
        queues: dayQueues.length,
        completedQueues: completedQ,
        appointments: dayAppts.length,
        revenue,
      };
    });
  }, [reportMode, selectedMonth, scopedTreatments, scopedQueues, scopedAppointments]);

  const activeDailyRows = React.useMemo(
    () =>
      monthlyDailyBreakdown.filter(
        (d) => d.visits > 0 || d.queues > 0 || d.appointments > 0
      ),
    [monthlyDailyBreakdown]
  );

  const peakDay = React.useMemo(() => {
    if (monthlyDailyBreakdown.length === 0) return null;
    return monthlyDailyBreakdown.reduce((best, cur) => {
      const curVal =
        chartMetric === 'fee' ? cur.revenue : chartMetric === 'queues' ? cur.queues : cur.visits;
      const bestVal =
        chartMetric === 'fee'
          ? best.revenue
          : chartMetric === 'queues'
            ? best.queues
            : best.visits;
      return curVal > bestVal ? cur : best;
    }, monthlyDailyBreakdown[0]);
  }, [monthlyDailyBreakdown, chartMetric]);

  const chartMaxVal = React.useMemo(() => {
    const vals = monthlyDailyBreakdown.map((d) =>
      chartMetric === 'fee' ? d.revenue : chartMetric === 'queues' ? d.queues : d.visits
    );
    return Math.max(1, ...vals);
  }, [monthlyDailyBreakdown, chartMetric]);

  const filteredLedgerTreatments = React.useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    if (!q) return scopedTreatments;
    return scopedTreatments.filter(
      (t) =>
        t.hn.toLowerCase().includes(q) ||
        t.vn.toLowerCase().includes(q) ||
        t.patientName.toLowerCase().includes(q) ||
        t.procedureName.toLowerCase().includes(q) ||
        t.dentistName.toLowerCase().includes(q) ||
        (t.icd10 || '').toLowerCase().includes(q) ||
        (t.tmCode || '').toLowerCase().includes(q)
    );
  }, [scopedTreatments, ledgerSearch]);

  const sortedDiseaseGroups = React.useMemo(() => {
    return [...stats.byDiseaseGroup].sort((a, b) =>
      icdChartMetric === 'fee' ? b.fee - a.fee : b.count - a.count
    );
  }, [stats.byDiseaseGroup, icdChartMetric]);

  const sortedTopIcdTm = React.useMemo(() => {
    return [...stats.byIcdTmCodes]
      .sort((a, b) => (icdChartMetric === 'fee' ? b.fee - a.fee : b.count - a.count))
      .slice(0, 8);
  }, [stats.byIcdTmCodes, icdChartMetric]);

  const handleFilterLedgerByCode = (token: string) => {
    if (!token || token === 'OTHER' || token === '-') return;
    const cleanToken = token.split('/')[0];
    setLedgerSearch((prev) => (prev === cleanToken ? '' : cleanToken));
    if (reportMode === 'monthly') {
      setMonthlyTableView('treatments');
    }
  };

  const handleMonthPickerChange = (ym: string) => {
    if (!ym) return;
    setSelectedMonth(ym);
    setInspectedDay(null);
    if (!selectedDate.startsWith(ym)) {
      onDateChange(`${ym}-01`);
    }
  };

  const handleDrillDownToDay = (dateStr: string) => {
    onDateChange(dateStr);
    setReportMode('daily');
  };

  const handleDownloadTreatmentsCsv = () => {
    const rows = scopedTreatments;
    const csv = exportTreatmentsToCsv(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download =
      reportMode === 'daily'
        ? `donphut-dental-daily-${selectedDate}.csv`
        : `donphut-dental-monthly-${selectedMonth}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadMonthlySummaryCsv = () => {
    const headers = [
      'วันที่',
      'หัตถการ(ครั้ง)',
      'ผู้ป่วยไม่ซ้ำ(HN)',
      'คิวทั้งหมด',
      'คิวเสร็จสิ้น',
      'นัดหมายออนไลน์',
      'มูลค่าบริการรวม(บาท)',
    ];
    const rows = monthlyDailyBreakdown.map((d) =>
      [
        d.date,
        d.visits,
        d.uniqueHn,
        d.queues,
        d.completedQueues,
        d.appointments,
        d.revenue,
      ].join(',')
    );
    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `donphut-dental-monthly-summary-${selectedMonth}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadExecutiveCsv = () => {
    const periodLabel =
      reportMode === 'daily'
        ? `${formatThaiShortDate(selectedDate)} (${selectedDate})`
        : `${formatThaiMonth(selectedMonth)} (${selectedMonth})`;
    const dentistScopeLabel =
      dentistFilter === 'all'
        ? `ทันตแพทย์ทั้งหมด (${availableDentists.length} ท่าน)`
        : dentistFilter;

    const csv = exportExecutiveDailySummaryCsv({
      reportMode,
      periodLabel,
      dentistScopeLabel,
      preparedBy: preparedByName,
      exportedAtLabel: new Date().toLocaleString('th-TH'),
      kpis: {
        uniquePatients: stats.uniquePatients,
        totalVisits: stats.totalVisits,
        totalQueues: scopedQueues.length,
        completedQueues: stats.completedQueues,
        waitingQueues: stats.waitingCount,
        skippedQueues: stats.skippedQueues,
        avgWaitMinutes: stats.avgWait,
        totalAppointments: scopedAppointments.length,
        confirmedOrCheckedInAppointments: stats.apptCompletedOrConfirmed,
        cancelledAppointments: stats.apptCancelled,
        totalRevenue: stats.totalRevenue,
        avgFeePerVisit: stats.avgFeePerVisit,
      },
      byPttype: stats.byPttype,
      byCategory: stats.byCategory,
      byDentist: stats.byDentist,
      dailyBreakdown: reportMode === 'monthly' ? activeDailyRows : undefined,
      treatments: scopedTreatments,
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download =
      reportMode === 'daily'
        ? `donphut-dental-executive-${selectedDate}.csv`
        : `donphut-dental-executive-${selectedMonth}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const maxCategoryCount = Math.max(1, ...stats.byCategory.map((c) => c.count));
  const inspectedRow =
    monthlyDailyBreakdown.find((d) => d.date === inspectedDay) ||
    (peakDay && (peakDay.visits > 0 || peakDay.queues > 0 || peakDay.revenue > 0) ? peakDay : null);

  return (
    <div className="space-y-6 print-only-full">
      {/* Header & Period Switcher */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 no-print">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Dashboard รายงานสรุปผลการปฏิบัติงานรายวันและรายเดือน
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              แผนกทันตกรรม โรงพยาบาลดอนพุด · ผู้ป่วยในระบบ{' '}
              <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200">
                {totalRegistryCounts.patients.toLocaleString('th-TH')}
              </span>{' '}
              ราย · ประวัติรักษาสะสม{' '}
              <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200">
                {totalRegistryCounts.treatments.toLocaleString('th-TH')}
              </span>{' '}
              รายการ
            </p>
          </div>

          {/* Segmented Daily / Monthly + Report View Toggle */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => setReportSection('overview')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  reportSection === 'overview'
                    ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                ภาพรวมสถิติ & กราฟ
              </button>
              <button
                type="button"
                onClick={() => setReportSection('nhso43')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  reportSection === 'nhso43'
                    ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                ส่งเบิก สปสช. & 43 แฟ้ม
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => setReportMode('daily')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  reportMode === 'daily'
                    ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                รายงานรายวัน
              </button>
              <button
                type="button"
                onClick={() => setReportMode('monthly')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  reportMode === 'monthly'
                    ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                รายงานรายเดือน
              </button>
            </div>
          </div>
        </div>

        {/* Filter & Export Bar */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {reportMode === 'daily' ? (
              <>
                <label className="inline-flex items-center gap-2 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 bg-slate-50 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200">
                  <Calendar className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => onDateChange(e.target.value)}
                    className="bg-transparent font-mono text-xs focus:outline-none tabular-nums dark:text-slate-100"
                  />
                </label>
                {selectedDate !== todayDate && (
                  <button
                    type="button"
                    onClick={() => onDateChange(todayDate)}
                    className="px-3 py-2 text-xs font-medium text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/60 whitespace-nowrap shrink-0"
                  >
                    กลับสู่วันนี้
                  </button>
                )}
                <span className="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline">
                  {formatThaiShortDate(selectedDate)}
                </span>
              </>
            ) : (
              <>
                <label className="inline-flex items-center gap-2 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 bg-slate-50 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200">
                  <Calendar className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => handleMonthPickerChange(e.target.value)}
                    className="bg-transparent font-mono text-xs focus:outline-none tabular-nums dark:text-slate-100"
                  />
                </label>
                {selectedMonth !== todayDate.slice(0, 7) && (
                  <button
                    type="button"
                    onClick={() => handleMonthPickerChange(todayDate.slice(0, 7))}
                    className="px-3 py-2 text-xs font-medium text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/60 whitespace-nowrap shrink-0"
                  >
                    เดือนปัจจุบัน
                  </button>
                )}
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  ประจำเดือน {formatThaiMonth(selectedMonth)}
                </span>
              </>
            )}

            <select
              value={dentistFilter}
              onChange={(e) => setDentistFilter(e.target.value)}
              aria-label="กรองตามทันตแพทย์"
              className="border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:border-teal-600"
            >
              <option value="all">ทันตแพทย์ทั้งหมด ({availableDentists.length})</option>
              {availableDentists.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => loadMonthData(selectedMonth)}
              disabled={loadingMonth}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingMonth ? 'animate-spin' : ''}`} />
              รีเฟรช
            </button>

            {reportSection === 'overview' && (
              <>
                <button
                  type="button"
                  onClick={handleDownloadTreatmentsCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  CSV รายการหัตถการ
                </button>

                <button
                  type="button"
                  onClick={handleDownloadExecutiveCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  ส่งออก CSV ผู้บริหาร
                </button>

                <button
                  type="button"
                  onClick={() => setShowExecutivePrint(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Printer className="w-4 h-4" />
                  พิมพ์รายงานผู้บริหาร (A4)
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {loadError && (
        <div className="no-print bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 px-4 py-3 rounded-xl text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {reportSection === 'nhso43' ? (
        <NhsoClaimExportPanel
          treatments={scopedTreatments}
          patients={patients}
          periodLabel={
            reportMode === 'daily'
              ? `${formatThaiShortDate(selectedDate)} (${selectedDate})`
              : `${formatThaiMonth(selectedMonth)} (${selectedMonth})`
          }
          periodFileSlug={reportMode === 'daily' ? selectedDate : selectedMonth}
          preparedBy={preparedByName}
        />
      ) : (
        <div className={showExecutivePrint ? 'space-y-6 no-print' : 'space-y-6'}>
      {/* Print Header */}
      <div className="hidden print:block border-b border-slate-300 pb-4 mb-4">
        <h1 className="text-xl font-bold text-slate-900">
          รายงานสรุปผลการปฏิบัติงานแผนกทันตกรรม โรงพยาบาลดอนพุด
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          {reportMode === 'daily'
            ? `รายงานประจำวันที่ ${formatThaiShortDate(selectedDate)} (${selectedDate})`
            : `รายงานประจำเดือน ${formatThaiMonth(selectedMonth)} (${selectedMonth})`}
          {dentistFilter !== 'all' ? ` · ${dentistFilter}` : ''} · พิมพ์เมื่อ{' '}
          {new Date().toLocaleString('th-TH')}
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 print:bg-white border border-slate-200 dark:border-slate-800 print:border-slate-300 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 print:text-slate-600">
            {reportMode === 'daily' ? 'หัตถการที่บันทึกวันนี้' : 'หัตถการสะสมประจำเดือน'}
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-3xl font-semibold font-mono text-slate-900 dark:text-slate-100 print:text-slate-900 tabular-nums">
              {stats.totalVisits.toLocaleString('th-TH')}
            </span>
            <span className="text-xs text-teal-700 dark:text-teal-400 print:text-teal-800 font-medium tabular-nums">
              {stats.uniquePatients.toLocaleString('th-TH')} ราย (HN)
            </span>
          </div>
          {reportMode === 'monthly' && (
            <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              เปิดบริการ {stats.activeServiceDays} วัน · เฉลี่ย {stats.avgVisitsPerDay} ครั้ง/วัน
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 print:bg-white border border-slate-200 dark:border-slate-800 print:border-slate-300 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 print:text-slate-600">
            {reportMode === 'daily' ? 'คิวตรวจวันนี้ (รอ / เสร็จสิ้น)' : 'คิวรับบริการตลอดเดือน'}
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-3xl font-semibold font-mono text-slate-900 dark:text-slate-100 print:text-slate-900 tabular-nums">
              {scopedQueues.length.toLocaleString('th-TH')}
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700 font-mono tabular-nums">
              เสร็จ {stats.completedQueues} · รอ {stats.waitingCount}
            </span>
          </div>
          {reportMode === 'monthly' && (
            <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              อัตราตรวจเสร็จ{' '}
              {scopedQueues.length > 0
                ? Math.round((stats.completedQueues / scopedQueues.length) * 100)
                : 0}
              % · ข้าม/ยกเลิก {stats.skippedQueues} คิว
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 print:bg-white border border-slate-200 dark:border-slate-800 print:border-slate-300 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 print:text-slate-600">
            เวลารอคอยเฉลี่ยและนัดหมาย
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-3xl font-semibold font-mono text-slate-900 dark:text-slate-100 print:text-slate-900 tabular-nums">
              {stats.avgWait}
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700 tabular-nums">
              นาที / คิว · นัด {scopedAppointments.length} ราย
            </span>
          </div>
          <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            ยืนยัน/มาตรวจ {stats.apptCompletedOrConfirmed} · ยกเลิก {stats.apptCancelled}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 print:bg-white border border-slate-200 dark:border-slate-800 print:border-slate-300 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 print:text-slate-600">
            {reportMode === 'daily' ? 'มูลค่าบริการรวมวันนี้' : 'มูลค่าบริการรวมรายเดือน'}
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-3xl font-semibold font-mono text-teal-700 dark:text-teal-400 print:text-slate-900 tabular-nums">
              ฿{stats.totalRevenue.toLocaleString('th-TH')}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 print:text-slate-600">
              บาท
            </span>
          </div>
          <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            เฉลี่ย ฿{stats.avgFeePerVisit.toLocaleString('th-TH')} / หัตถการ
          </div>
        </div>
      </div>

      {/* Monthly Daily Trend Chart */}
      {reportMode === 'monthly' && (
        <section className="bg-white dark:bg-slate-900 print:bg-white border border-slate-200 dark:border-slate-800 print:border-slate-300 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <BarChart3 className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <span>กราฟแนวโน้มรายวันตลอดเดือน {formatThaiMonth(selectedMonth)}</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                คลิกแท่งข้อมูลของแต่ละวันเพื่อเจาะดูรายงานรายวัน (Daily Drill-down)
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg no-print">
              {(
                [
                  ['visits', 'หัตถการ (ครั้ง)'],
                  ['fee', 'มูลค่าบริการ (บาท)'],
                  ['queues', 'คิวตรวจ (คิว)'],
                ] as const
              ).map(([metricId, label]) => (
                <button
                  key={metricId}
                  type="button"
                  onClick={() => setChartMetric(metricId)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    chartMetric === metricId
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {loadingMonth ? (
            <div className="h-44 flex items-end gap-1.5 pt-4">
              {Array.from({ length: 15 }).map((_, idx) => (
                <div
                  key={idx}
                  className="flex-1 bg-slate-100 dark:bg-slate-800 rounded-t animate-pulse"
                  style={{ height: `${25 + ((idx * 17) % 65)}%` }}
                />
              ))}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto pb-1">
                <div className="min-w-[640px] h-44 flex items-end gap-1 pt-4 border-b border-slate-200 dark:border-slate-800">
                  {monthlyDailyBreakdown.map((day) => {
                    const value =
                      chartMetric === 'fee'
                        ? day.revenue
                        : chartMetric === 'queues'
                          ? day.queues
                          : day.visits;
                    const heightPct = value > 0 ? Math.max(8, Math.round((value / chartMaxVal) * 100)) : 2;
                    const isFocused = inspectedRow?.date === day.date;
                    const isToday = day.date === todayDate;
                    return (
                      <button
                        key={day.date}
                        type="button"
                        onMouseEnter={() => setInspectedDay(day.date)}
                        onFocus={() => setInspectedDay(day.date)}
                        onClick={() => handleDrillDownToDay(day.date)}
                        title={`${formatThaiShortDate(day.date)}: ${day.visits} หัตถการ · ${day.queues} คิว · ฿${day.revenue.toLocaleString('th-TH')}`}
                        className="group flex-1 h-full flex flex-col justify-end items-center gap-1 focus:outline-none"
                      >
                        <div className="w-full flex-1 flex items-end justify-center px-[1px]">
                          <div
                            className={`w-full rounded-t transition-colors ${
                              value === 0
                                ? day.isWeekend
                                  ? 'bg-slate-100 dark:bg-slate-800/60'
                                  : 'bg-slate-200/70 dark:bg-slate-800'
                                : isFocused
                                  ? 'bg-teal-600 dark:bg-teal-400'
                                  : 'bg-teal-700/80 dark:bg-teal-600/85 group-hover:bg-teal-600 dark:group-hover:bg-teal-400'
                            }`}
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <span
                          className={`text-[10px] font-mono tabular-nums pb-1 ${
                            isToday
                              ? 'font-bold text-teal-700 dark:text-teal-400'
                              : day.isWeekend
                                ? 'text-slate-400 dark:text-slate-500'
                                : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {String(day.dayNumber).padStart(2, '0')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
                {inspectedRow ? (
                  <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
                    <span className="font-sans font-semibold text-slate-900 dark:text-slate-100">
                      {formatThaiShortDate(inspectedRow.date)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>หัตถการ {inspectedRow.visits} ครั้ง</span>
                    <span aria-hidden="true">·</span>
                    <span>คิว {inspectedRow.queues} ราย</span>
                    <span aria-hidden="true">·</span>
                    <span>นัด {inspectedRow.appointments} ราย</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-teal-700 dark:text-teal-400 font-semibold">
                      ฿{inspectedRow.revenue.toLocaleString('th-TH')}
                    </span>
                  </div>
                ) : (
                  <span>ยังไม่มีรายการบันทึกบริการในเดือน {formatThaiMonth(selectedMonth)}</span>
                )}

                {inspectedRow && (
                  <button
                    type="button"
                    onClick={() => handleDrillDownToDay(inspectedRow.date)}
                    className="no-print text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
                  >
                    เปิดดูรายละเอียดวันที่ {inspectedRow.dayNumber} →
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {/* Breakdown Grids */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Treatment Category Distribution */}
        <div className="bg-white dark:bg-slate-900 print:bg-white border border-slate-200 dark:border-slate-800 print:border-slate-300 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900 pb-3 border-b border-slate-100 dark:border-slate-800 print:border-slate-200">
            สถิติแยกตามประเภทหัตถการทันตกรรม
          </h3>
          <div className="mt-4 space-y-3">
            {stats.byCategory.map((item) => {
              const pct = Math.round((item.count / maxCategoryCount) * 100);
              return (
                <div key={item.category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-slate-700 dark:text-slate-200 print:text-slate-800">
                      {item.category}
                    </span>
                    <span className="font-mono text-slate-600 dark:text-slate-300 print:text-slate-700 tabular-nums">
                      {item.count} ครั้ง ({item.sharePct}%) · ฿{item.fee.toLocaleString('th-TH')}
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 dark:bg-slate-800 print:bg-slate-200 rounded overflow-hidden">
                    <div
                      className="h-full bg-teal-600 dark:bg-teal-500 rounded transition-all"
                      style={{ width: `${item.count > 0 ? Math.max(6, pct) : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Insurance Scheme & Dentist Workload */}
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 print:bg-white border border-slate-200 dark:border-slate-800 print:border-slate-300 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900 pb-3 border-b border-slate-100 dark:border-slate-800 print:border-slate-200">
              สถิติแยกตามสิทธิ์การรักษา (HOSxP pttype)
            </h3>
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 print:divide-slate-200">
              {stats.byPttype.map((pt) => (
                <div key={pt.code} className="py-2.5 flex items-center justify-between text-xs gap-2">
                  <span className="text-slate-700 dark:text-slate-300 print:text-slate-800 font-medium">
                    {pt.label}
                  </span>
                  <span className="font-mono text-slate-900 dark:text-slate-100 print:text-slate-900 tabular-nums">
                    {pt.count} ครั้ง ({pt.sharePct}%) · ฿{pt.fee.toLocaleString('th-TH')}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 print:bg-white border border-slate-200 dark:border-slate-800 print:border-slate-300 rounded-xl p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 print:border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900">
                ภาระงานรายทันตแพทย์ (Dentist Workload)
              </h3>
              <Users className="w-4 h-4 text-slate-400 dark:text-slate-500" />
            </div>
            {stats.byDentist.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                {reportMode === 'daily'
                  ? 'ยังไม่มีบันทึกหัตถการสำหรับวันที่เลือก'
                  : 'ยังไม่มีบันทึกหัตถการในเดือนที่เลือก'}
              </p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 print:divide-slate-200">
                {stats.byDentist.map((d) => (
                  <div key={d.name} className="py-2.5 flex items-center justify-between text-xs gap-2">
                    <div>
                      <div className="text-slate-800 dark:text-slate-200 print:text-slate-800 font-medium">
                        {d.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        ผู้ป่วยไม่ซ้ำ {d.uniqueHn} ราย · สัดส่วน {d.sharePct}%
                      </div>
                    </div>
                    <span className="font-mono text-slate-900 dark:text-slate-100 print:text-slate-900 tabular-nums font-medium">
                      {d.visits} ครั้ง · ฿{d.fee.toLocaleString('th-TH')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ICD-10 Disease Groups & Top ICD-10-TM Codes Chart */}
      <section className="print-avoid-break bg-white dark:bg-slate-900 print:bg-white border border-slate-200 dark:border-slate-800 print:border-slate-300 rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 print:border-slate-200 pb-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900">
              <BarChart3 className="w-4 h-4 text-teal-700 dark:text-teal-400 print:text-slate-700" />
              <span>กราฟสถิติกลุ่มโรคและรหัส ICD-10-TM ยอดนิยม</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {sortedDiseaseGroups.length > 0
                ? `อันดับ 1 กลุ่มโรค: ${sortedDiseaseGroups[0].label} (${sortedDiseaseGroups[0].count} ครั้ง · ${sortedDiseaseGroups[0].sharePct}%) · คลิกที่แถบเพื่อกรองตารางรายการด้านล่าง`
                : 'จำแนกตามกลุ่มโรคทางทันตกรรม (ICD-10) และรหัสหัตถการกรมบัญชีกลาง (ICD-10-TM)'}
            </p>
          </div>

          <div className="flex items-center gap-2 no-print">
            {ledgerSearch && (
              <button
                type="button"
                onClick={() => setLedgerSearch('')}
                className="px-2.5 py-1 text-[11px] font-medium text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-md hover:bg-teal-100 dark:hover:bg-teal-900/60 whitespace-nowrap shrink-0"
              >
                ล้างตัวกรอง: {ledgerSearch}
              </button>
            )}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setIcdChartMetric('count')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  icdChartMetric === 'count'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                ตามจำนวน (ครั้ง)
              </button>
              <button
                type="button"
                onClick={() => setIcdChartMetric('fee')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  icdChartMetric === 'fee'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                ตามมูลค่า (บาท)
              </button>
            </div>
          </div>
        </div>

        {scopedTreatments.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            {reportMode === 'daily'
              ? `ยังไม่มีข้อมูลรหัสโรค ICD-10 และ ICD-10-TM สำหรับวันที่ ${formatThaiShortDate(selectedDate)}`
              : `ยังไม่มีข้อมูลรหัสโรค ICD-10 และ ICD-10-TM สำหรับเดือน ${formatThaiMonth(selectedMonth)}`}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Left: Disease Groups (ICD-10) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200 print:text-slate-900 pb-1 border-b border-slate-100 dark:border-slate-800">
                <span>สัดส่วนกลุ่มโรคทางทันตกรรม (ICD-10 Groups)</span>
                <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {sortedDiseaseGroups.length} กลุ่มโรค
                </span>
              </div>

              <div className="space-y-3">
                {sortedDiseaseGroups.map((grp, idx) => {
                  const maxVal = Math.max(
                    1,
                    ...sortedDiseaseGroups.map((g) =>
                      icdChartMetric === 'fee' ? g.fee : g.count
                    )
                  );
                  const currentVal = icdChartMetric === 'fee' ? grp.fee : grp.count;
                  const widthPct = currentVal > 0 ? Math.max(6, Math.round((currentVal / maxVal) * 100)) : 0;
                  const filterKey = grp.codePrefix.split('/')[0];
                  const isFiltered = Boolean(ledgerSearch) && ledgerSearch === filterKey;

                  return (
                    <button
                      key={grp.codePrefix}
                      type="button"
                      onClick={() => handleFilterLedgerByCode(grp.codePrefix)}
                      className={`w-full text-left space-y-1.5 p-2 -mx-2 rounded-lg transition-colors ${
                        isFiltered
                          ? 'bg-teal-50/90 dark:bg-teal-950/50'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <div className="min-w-0 truncate">
                          <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 mr-1.5 tabular-nums">
                            {String(idx + 1).padStart(2, '0')}.
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-teal-700 dark:text-teal-400 mr-1.5">
                            {grp.codePrefix}
                          </span>
                          <span className="font-medium text-slate-800 dark:text-slate-200 print:text-slate-900">
                            {grp.label}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 print:text-slate-800 tabular-nums shrink-0">
                          {grp.count} ครั้ง ({grp.sharePct}%) · {grp.uniqueHn} HN · ฿{grp.fee.toLocaleString('th-TH')}
                        </span>
                      </div>
                      <div className="h-2.5 bg-slate-100 dark:bg-slate-800 print:bg-slate-200 rounded overflow-hidden">
                        <div
                          className={`h-full rounded transition-all ${
                            idx === 0
                              ? 'bg-teal-700 dark:bg-teal-400'
                              : idx === 1
                                ? 'bg-teal-600/85 dark:bg-teal-500/85'
                                : 'bg-teal-500/70 dark:bg-teal-600/75'
                          }`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right: Top ICD-10-TM & Procedure Codes */}
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200 print:text-slate-900 pb-1 border-b border-slate-100 dark:border-slate-800">
                <span>อันดับรหัส ICD-10 / ICD-10-TM ยอดนิยม (Top {sortedTopIcdTm.length})</span>
                <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  จาก {stats.totalVisits.toLocaleString('th-TH')} หัตถการ
                </span>
              </div>

              <div className="space-y-3">
                {sortedTopIcdTm.map((item, idx) => {
                  const maxVal = Math.max(
                    1,
                    ...sortedTopIcdTm.map((c) => (icdChartMetric === 'fee' ? c.fee : c.count))
                  );
                  const currentVal = icdChartMetric === 'fee' ? item.fee : item.count;
                  const widthPct = currentVal > 0 ? Math.max(6, Math.round((currentVal / maxVal) * 100)) : 0;
                  const isFiltered = Boolean(ledgerSearch) && ledgerSearch === item.filterToken;

                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => handleFilterLedgerByCode(item.filterToken)}
                      className={`w-full text-left space-y-1.5 p-2 -mx-2 rounded-lg transition-colors ${
                        isFiltered
                          ? 'bg-teal-50/90 dark:bg-teal-950/50'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <div className="min-w-0 truncate">
                          <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 mr-1.5 tabular-nums">
                            {String(idx + 1).padStart(2, '0')}.
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100 mr-1.5">
                            {item.icd10} / TM {item.tmCode}
                          </span>
                          <span className="text-slate-600 dark:text-slate-300 print:text-slate-800">
                            {item.procedureName}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 print:text-slate-800 tabular-nums shrink-0">
                          {item.count} ครั้ง ({item.sharePct}%) · ฿{item.fee.toLocaleString('th-TH')}
                        </span>
                      </div>
                      <div className="h-2.5 bg-slate-100 dark:bg-slate-800 print:bg-slate-200 rounded overflow-hidden">
                        <div
                          className={`h-full rounded transition-all ${
                            idx === 0
                              ? 'bg-sky-700 dark:bg-sky-400'
                              : idx === 1
                                ? 'bg-sky-600/85 dark:bg-sky-500/85'
                                : 'bg-sky-500/70 dark:bg-sky-600/75'
                          }`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Bottom Ledger Section: Monthly Daily Rollup OR Treatment Ledger */}
      <div className="bg-white dark:bg-slate-900 print:bg-white border border-slate-200 dark:border-slate-800 print:border-slate-300 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 print:border-slate-300 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900">
              {reportMode === 'daily'
                ? `ตารางสรุปรายการรักษาประจำวันที่ ${formatThaiShortDate(selectedDate)}`
                : monthlyTableView === 'daily_summary'
                  ? `ตารางสรุปยอดรายวัน ประจำเดือน ${formatThaiMonth(selectedMonth)}`
                  : `รายการหัตถการทั้งหมด ประจำเดือน ${formatThaiMonth(selectedMonth)}`}
            </h3>

            {reportMode === 'monthly' && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg no-print">
                <button
                  type="button"
                  onClick={() => setMonthlyTableView('daily_summary')}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    monthlyTableView === 'daily_summary'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  สรุปรายวัน ({activeDailyRows.length} วัน)
                </button>
                <button
                  type="button"
                  onClick={() => setMonthlyTableView('treatments')}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    monthlyTableView === 'treatments'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  รายการหัตถการ ({scopedTreatments.length})
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 no-print">
            {(reportMode === 'daily' || monthlyTableView === 'treatments') && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  placeholder="ค้นหา HN / ชื่อ / หัตถการ / ICD-10..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:border-teal-600"
                />
              </div>
            )}

            <button
              type="button"
              onClick={
                reportMode === 'monthly' && monthlyTableView === 'daily_summary'
                  ? handleDownloadMonthlySummaryCsv
                  : handleDownloadTreatmentsCsv
              }
              className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              ดาวน์โหลด CSV
            </button>
          </div>
        </div>

        {reportMode === 'monthly' && monthlyTableView === 'daily_summary' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 print:border-slate-300 bg-slate-50 dark:bg-slate-800/70 print:bg-slate-100 text-[11px] font-semibold text-slate-600 dark:text-slate-300 print:text-slate-800">
                  <th className="py-2.5 px-4">วันที่ให้บริการ</th>
                  <th className="py-2.5 px-4 text-right">คิวทั้งหมด</th>
                  <th className="py-2.5 px-4 text-right">คิวเสร็จสิ้น</th>
                  <th className="py-2.5 px-4 text-right">หัตถการ (ครั้ง)</th>
                  <th className="py-2.5 px-4 text-right">ผู้ป่วย (HN)</th>
                  <th className="py-2.5 px-4 text-right">นัดหมาย</th>
                  <th className="py-2.5 px-4 text-right">มูลค่าบริการ (บาท)</th>
                  <th className="py-2.5 px-4 text-right no-print">ดูรายวัน</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 print:divide-slate-200 text-xs">
                {loadingMonth ? (
                  Array.from({ length: 4 }).map((_, idx) => (
                    <tr key={idx}>
                      <td colSpan={8} className="py-3 px-4">
                        <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
                      </td>
                    </tr>
                  ))
                ) : activeDailyRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500 dark:text-slate-400">
                      ยังไม่มีข้อมูลการให้บริการในเดือน {formatThaiMonth(selectedMonth)}
                    </td>
                  </tr>
                ) : (
                  <>
                    {activeDailyRows.map((d) => (
                      <tr key={d.date} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="py-2.5 px-4 font-mono text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                          {d.date}{' '}
                          <span className="font-sans text-[11px] text-slate-500 dark:text-slate-400">
                            ({formatThaiShortDate(d.date)})
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          {d.queues}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          {d.completedQueues}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                          {d.visits}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          {d.uniqueHn}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          {d.appointments}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-teal-700 dark:text-teal-400">
                          {d.revenue.toLocaleString('th-TH')}
                        </td>
                        <td className="py-2.5 px-4 text-right no-print">
                          <button
                            type="button"
                            onClick={() => handleDrillDownToDay(d.date)}
                            className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
                          >
                            ดูรายวัน
                          </button>
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-50 dark:bg-slate-800/70 font-semibold text-slate-900 dark:text-slate-100">
                      <td className="py-2.5 px-4">
                        รวมตลอดเดือน ({activeDailyRows.length} วันทำการที่มีข้อมูล)
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {scopedQueues.length}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {stats.completedQueues}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {stats.totalVisits}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {stats.uniquePatients}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {scopedAppointments.length}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-teal-700 dark:text-teal-400">
                        {stats.totalRevenue.toLocaleString('th-TH')}
                      </td>
                      <td className="py-2.5 px-4 no-print" />
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 print:border-slate-300 bg-slate-50 dark:bg-slate-800/70 print:bg-slate-100 text-[11px] font-semibold text-slate-600 dark:text-slate-300 print:text-slate-800">
                  <th className="py-2.5 px-4">{reportMode === 'daily' ? 'เวลา' : 'วันที่ / เวลา'}</th>
                  <th className="py-2.5 px-4">HN / VN</th>
                  <th className="py-2.5 px-4">ผู้รับบริการ</th>
                  <th className="py-2.5 px-4">ซี่ฟัน / รหัส</th>
                  <th className="py-2.5 px-4">หัตถการ</th>
                  <th className="py-2.5 px-4">ทันตแพทย์</th>
                  <th className="py-2.5 px-4 text-right">ค่าบริการ (บาท)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 print:divide-slate-200 text-xs">
                {loadingMonth && filteredLedgerTreatments.length === 0 ? (
                  Array.from({ length: 4 }).map((_, idx) => (
                    <tr key={idx}>
                      <td colSpan={7} className="py-3 px-4">
                        <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
                      </td>
                    </tr>
                  ))
                ) : filteredLedgerTreatments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500 dark:text-slate-400">
                      {reportMode === 'daily'
                        ? `ยังไม่มีรายการรักษาในวันที่ ${selectedDate}`
                        : `ยังไม่มีรายการรักษาในเดือน ${formatThaiMonth(selectedMonth)}`}
                    </td>
                  </tr>
                ) : (
                  filteredLedgerTreatments.map((t) => (
                    <tr key={t.id || t.vn} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300 print:text-slate-800 tabular-nums whitespace-nowrap">
                        {reportMode === 'daily'
                          ? t.visitTime || '-'
                          : `${t.visitDate} ${t.visitTime || ''}`.trim()}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-800 dark:text-slate-200 print:text-slate-900 tabular-nums whitespace-nowrap">
                        {t.hn} <span className="text-slate-400 dark:text-slate-500">/</span> {t.vn}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100 print:text-slate-900">
                        {t.patientName}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300 print:text-slate-800 tabular-nums whitespace-nowrap">
                        {t.toothNumber || '-'} · {t.icd10 || '-'}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 dark:text-slate-200 print:text-slate-800">
                        {t.procedureName}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 print:text-slate-800 whitespace-nowrap">
                        {t.dentistName}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-right font-medium text-slate-900 dark:text-slate-100 print:text-slate-900 tabular-nums whitespace-nowrap">
                        {(t.fee ?? 0).toLocaleString('th-TH')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </div>
      )}

      <ExecutiveReportPrintModal
        isOpen={showExecutivePrint}
        onClose={() => setShowExecutivePrint(false)}
        onDownloadExecutiveCsv={handleDownloadExecutiveCsv}
        reportMode={reportMode}
        selectedDate={selectedDate}
        selectedMonth={selectedMonth}
        periodLabel={
          reportMode === 'daily'
            ? `${formatThaiShortDate(selectedDate)} (${selectedDate})`
            : `${formatThaiMonth(selectedMonth)} (${selectedMonth})`
        }
        dentistScopeLabel={
          dentistFilter === 'all'
            ? `ทันตแพทย์ทั้งหมด (${availableDentists.length} ท่าน)`
            : dentistFilter
        }
        preparedByDefault={preparedByName}
        stats={{
          totalVisits: stats.totalVisits,
          uniquePatients: stats.uniquePatients,
          totalQueues: scopedQueues.length,
          completedQueues: stats.completedQueues,
          waitingCount: stats.waitingCount,
          skippedQueues: stats.skippedQueues,
          avgWait: stats.avgWait,
          totalAppointments: scopedAppointments.length,
          apptCompletedOrConfirmed: stats.apptCompletedOrConfirmed,
          apptCancelled: stats.apptCancelled,
          totalRevenue: stats.totalRevenue,
          avgFeePerVisit: stats.avgFeePerVisit,
          activeServiceDays: stats.activeServiceDays,
          avgVisitsPerDay: stats.avgVisitsPerDay,
          byCategory: stats.byCategory,
          byPttype: stats.byPttype,
          byDentist: stats.byDentist,
        }}
        activeDailyRows={activeDailyRows}
        treatments={scopedTreatments}
      />
    </div>
  );
};
