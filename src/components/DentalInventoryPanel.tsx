import React from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  ClipboardList,
  Edit3,
  FileSpreadsheet,
  Package,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  DENTAL_ROOMS,
  DENTIST_ROSTER,
  INVENTORY_CATEGORIES,
  INVENTORY_STORAGE_LOCATIONS,
  type InventoryCategory,
  type InventoryItem,
  type InventoryTransaction,
  type InventoryTxType,
  type UserRole,
} from '../types/dental';
import {
  deleteInventoryItem,
  fetchDentalInventory,
  fetchInventoryTransactions,
  recordInventoryTransactionAtomic,
  saveInventoryItem,
  seedDentalInventorySample,
  todayIsoDate,
} from '../lib/dentalService';
import { exportDentalInventoryToCsv, exportInventoryTransactionsToCsv } from '../lib/hosxpCsv';

interface DentalInventoryPanelProps {
  staffDisplayName: string;
  userRole: UserRole;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

type StockStatusFilter = 'all' | 'low_stock' | 'normal' | 'expiring';

function getDaysUntilExpiry(expiryDate?: string): number | null {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return null;
  const expMs = new Date(`${expiryDate}T00:00:00`).getTime();
  if (Number.isNaN(expMs)) return null;
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.ceil((expMs - todayMidnight) / 86400000);
}

export const DentalInventoryPanel: React.FC<DentalInventoryPanelProps> = ({
  staffDisplayName,
  userRole,
  onNotify,
}) => {
  const [todayDate] = React.useState(() => todayIsoDate());
  const [items, setItems] = React.useState<InventoryItem[]>([]);
  const [transactions, setTransactions] = React.useState<InventoryTransaction[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);

  const [activeSubView, setActiveSubView] = React.useState<'stock' | 'ledger'>('stock');
  const [searchQuery, setSearchQuery] = React.useState('');
  const [categoryFilter, setCategoryFilter] = React.useState<string>('all');
  const [statusFilter, setStatusFilter] = React.useState<StockStatusFilter>('all');

  const [ledgerDate, setLedgerDate] = React.useState(() => todayIsoDate());
  const [ledgerShowAllDates, setLedgerShowAllDates] = React.useState(true);

  // Add / Edit Item Modal State
  const [showItemModal, setShowItemModal] = React.useState(false);
  const [editingItem, setEditingItem] = React.useState<InventoryItem | null>(null);
  const [itemCode, setItemCode] = React.useState('');
  const [itemName, setItemName] = React.useState('');
  const [itemCategory, setItemCategory] = React.useState<InventoryCategory>('วัสดุอุดฟัน');
  const [itemUnit, setItemUnit] = React.useState('หลอด');
  const [itemQty, setItemQty] = React.useState('10');
  const [itemReorderPoint, setItemReorderPoint] = React.useState('5');
  const [itemUnitCost, setItemUnitCost] = React.useState('0');
  const [itemLotNumber, setItemLotNumber] = React.useState('');
  const [itemExpiryDate, setItemExpiryDate] = React.useState('');
  const [itemLocation, setItemLocation] = React.useState(INVENTORY_STORAGE_LOCATIONS[0]);

  // Daily Withdrawal / Restock Modal State
  const [showTxModal, setShowTxModal] = React.useState(false);
  const [txItemId, setTxItemId] = React.useState('');
  const [txType, setTxType] = React.useState<InventoryTxType>('withdraw');
  const [txQuantity, setTxQuantity] = React.useState('1');
  const [txDate, setTxDate] = React.useState(() => todayIsoDate());
  const [txRoom, setTxRoom] = React.useState(DENTAL_ROOMS[0]);
  const [txRequestedBy, setTxRequestedBy] = React.useState(staffDisplayName || DENTIST_ROSTER[0]);
  const [txReferenceDoc, setTxReferenceDoc] = React.useState('');
  const [txNote, setTxNote] = React.useState('');

  const loadInventoryData = React.useCallback(async () => {
    setLoading(true);
    try {
      const [invList, txList] = await Promise.all([
        fetchDentalInventory(),
        fetchInventoryTransactions(ledgerShowAllDates ? undefined : ledgerDate),
      ]);
      setItems(invList);
      setTransactions(txList);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลคลังวัสดุทันตกรรมได้'
      );
    } finally {
      setLoading(false);
    }
  }, [ledgerDate, ledgerShowAllDates, onNotify]);

  React.useEffect(() => {
    loadInventoryData();
  }, [loadInventoryData]);

  React.useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showTxModal) setShowTxModal(false);
        if (showItemModal) setShowItemModal(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [showTxModal, showItemModal]);

  const inventorySummary = React.useMemo(() => {
    let outOfStock = 0;
    let lowStock = 0;
    let expiringSoon = 0;
    let totalValuation = 0;
    const alertItems: Array<InventoryItem & { alertReason: string }> = [];

    for (const item of items) {
      const daysToExp = getDaysUntilExpiry(item.expiryDate);
      const isOut = item.currentQty <= 0;
      const isLow = item.currentQty > 0 && item.currentQty <= item.reorderPoint;
      const isExpiring = daysToExp !== null && daysToExp <= 60;

      if (isOut) {
        outOfStock += 1;
        alertItems.push({ ...item, alertReason: 'หมดสต็อก (0)' });
      } else if (isLow) {
        lowStock += 1;
        alertItems.push({
          ...item,
          alertReason: `ใกล้หมด (${item.currentQty}/${item.reorderPoint} ${item.unit})`,
        });
      } else if (isExpiring) {
        alertItems.push({
          ...item,
          alertReason:
            daysToExp !== null && daysToExp < 0
              ? 'หมดอายุแล้ว'
              : `ใกล้หมดอายุใน ${daysToExp} วัน`,
        });
      }

      if (isExpiring) {
        expiringSoon += 1;
      }

      totalValuation += Math.max(0, item.currentQty) * Math.max(0, Number(item.unitCost || 0));
    }

    const todayWithdraws = transactions.filter(
      (t) => t.txDate === todayDate && t.txType === 'withdraw'
    ).length;
    const todayRestocks = transactions.filter(
      (t) => t.txDate === todayDate && t.txType === 'restock'
    ).length;

    return {
      totalItems: items.length,
      outOfStock,
      lowStock,
      lowOrOutCount: outOfStock + lowStock,
      expiringSoon,
      totalValuation: Math.round(totalValuation),
      todayWithdraws,
      todayRestocks,
      alertItems,
    };
  }, [items, transactions, todayDate]);

  const filteredItems = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      const isLowOrOut = item.currentQty <= item.reorderPoint;
      const daysExp = getDaysUntilExpiry(item.expiryDate);
      const isExpiring = daysExp !== null && daysExp <= 60;

      if (statusFilter === 'low_stock' && !isLowOrOut) return false;
      if (statusFilter === 'normal' && isLowOrOut) return false;
      if (statusFilter === 'expiring' && !isExpiring) return false;

      if (!q) return true;
      return (
        item.itemCode.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        (item.storageLocation || '').toLowerCase().includes(q) ||
        (item.lotNumber || '').toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, categoryFilter, statusFilter]);

  const openCreateItemModal = () => {
    setEditingItem(null);
    setItemCode(`MAT-${String(items.length + 1).padStart(3, '0')}`);
    setItemName('');
    setItemCategory('วัสดุอุดฟัน');
    setItemUnit('หลอด');
    setItemQty('10');
    setItemReorderPoint('5');
    setItemUnitCost('0');
    setItemLotNumber('');
    setItemExpiryDate('');
    setItemLocation(INVENTORY_STORAGE_LOCATIONS[0]);
    setShowItemModal(true);
  };

  const openEditItemModal = (item: InventoryItem) => {
    setEditingItem(item);
    setItemCode(item.itemCode);
    setItemName(item.name);
    setItemCategory(item.category);
    setItemUnit(item.unit);
    setItemQty(String(item.currentQty));
    setItemReorderPoint(String(item.reorderPoint));
    setItemUnitCost(String(item.unitCost ?? 0));
    setItemLotNumber(item.lotNumber || '');
    setItemExpiryDate(item.expiryDate || '');
    setItemLocation(item.storageLocation || INVENTORY_STORAGE_LOCATIONS[0]);
    setShowItemModal(true);
  };

  const openTransactionModal = (presetItemId?: string, presetType: InventoryTxType = 'withdraw') => {
    const targetId = presetItemId || items[0]?.id || items[0]?.itemCode || '';
    setTxItemId(targetId);
    setTxType(presetType);
    setTxQuantity('1');
    setTxDate(todayIsoDate());
    setTxRoom(presetType === 'restock' ? 'ห้องคลังทันตกรรม รพ.ดอนพุด' : DENTAL_ROOMS[0]);
    setTxRequestedBy(staffDisplayName || DENTIST_ROSTER[0]);
    setTxReferenceDoc('');
    setTxNote('');
    setShowTxModal(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemCode.trim() || !itemName.trim() || !itemUnit.trim()) {
      onNotify('error', 'กรุณากรอกรหัสวัสดุ ชื่อรายการ และหน่วยนับให้ครบถ้วน');
      return;
    }
    setBusy(true);
    try {
      await saveInventoryItem(
        {
          itemCode: itemCode.trim(),
          name: itemName.trim(),
          category: itemCategory,
          unit: itemUnit.trim(),
          currentQty: Math.max(0, Number(itemQty) || 0),
          reorderPoint: Math.max(0, Number(itemReorderPoint) || 0),
          unitCost: Math.max(0, Number(itemUnitCost) || 0),
          lotNumber: itemLotNumber.trim(),
          expiryDate: itemExpiryDate.trim(),
          storageLocation: itemLocation.trim(),
        },
        editingItem?.id
      );
      setShowItemModal(false);
      await loadInventoryData();
      onNotify(
        'success',
        editingItem
          ? `อัปเดตข้อมูลวัสดุ ${itemCode.trim()} เรียบร้อยแล้ว`
          : `เพิ่มวัสดุ ${itemName.trim()} เข้าสู่คลังแล้ว`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลวัสดุได้');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteItem = async (item: InventoryItem) => {
    const id = item.id || item.itemCode;
    setBusy(true);
    try {
      await deleteInventoryItem(id);
      await loadInventoryData();
      onNotify('success', `ลบรายการ ${item.itemCode} ออกจากคลังแล้ว`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'ไม่สามารถลบรายการวัสดุได้');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txItemId) {
      onNotify('error', 'กรุณาเลือกรายการวัสดุหรือเครื่องมือ');
      return;
    }
    const qtyNum = Number(txQuantity);
    if (Number.isNaN(qtyNum) || qtyNum < 0 || (txType !== 'adjust' && qtyNum <= 0)) {
      onNotify('error', 'กรุณาระบุจำนวนที่ถูกต้อง');
      return;
    }

    setBusy(true);
    try {
      const res = await recordInventoryTransactionAtomic({
        itemId: txItemId,
        txType,
        quantity: qtyNum,
        txDate,
        departmentRoom: txRoom,
        requestedBy: txRequestedBy || staffDisplayName,
        referenceDoc: txReferenceDoc,
        note: txNote,
      });
      setShowTxModal(false);
      await loadInventoryData();
      const targetItem = items.find((i) => (i.id || i.itemCode) === txItemId);
      const lowAlert =
        targetItem && res.balanceAfter <= targetItem.reorderPoint
          ? ` (แจ้งเตือน: คงเหลือ ${res.balanceAfter} ${targetItem.unit} ถึงเกณฑ์ต้องสั่งซื้อเพิ่ม)`
          : '';
      onNotify(
        'success',
        `บันทึก${txType === 'withdraw' ? 'เบิกจ่าย' : txType === 'restock' ? 'รับเข้าคลัง' : 'ปรับยอด'}เรียบร้อย คงเหลือ ${res.balanceAfter} ${targetItem?.unit || ''}${lowAlert}`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'ไม่สามารถบันทึกรายการเบิก-จ่ายได้');
    } finally {
      setBusy(false);
    }
  };

  const handleSeedSamples = async () => {
    setBusy(true);
    try {
      const count = await seedDentalInventorySample();
      await loadInventoryData();
      onNotify('success', `โหลดรายการวัสดุมาตรฐานแผนกทันตกรรม ${count} รายการเรียบร้อยแล้ว`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'ไม่สามารถโหลดรายการตัวอย่างได้');
    } finally {
      setBusy(false);
    }
  };

  const handleExportStockCsv = () => {
    const csv = exportDentalInventoryToCsv(filteredItems);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `donphut-dental-inventory-${todayDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportLedgerCsv = () => {
    const csv = exportInventoryTransactionsToCsv(transactions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `donphut-dental-stock-ledger-${ledgerShowAllDates ? 'all' : ledgerDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const selectedTxItem = items.find((i) => (i.id || i.itemCode) === txItemId);
  const parsedTxQty = Math.max(0, Number(txQuantity) || 0);
  const projectedBalance = selectedTxItem
    ? txType === 'withdraw'
      ? selectedTxItem.currentQty - parsedTxQty
      : txType === 'restock'
        ? selectedTxItem.currentQty + parsedTxQty
        : parsedTxQty
    : 0;

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Package className="w-5 h-5 text-teal-700 dark:text-teal-400" />
              <span>บริหารคลังวัสดุและเครื่องมือทันตกรรม (Dental Inventory)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              แผนกทันตกรรม โรงพยาบาลดอนพุด · ตรวจสอบยอดคงคลัง แจ้งเตือนจุดสั่งซื้อ (Reorder Point) และบันทึกการเบิก-จ่ายประจำวัน
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {items.length === 0 && !loading && (
              <button
                type="button"
                disabled={busy}
                onClick={handleSeedSamples}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-colors whitespace-nowrap shrink-0"
              >
                โหลดวัสดุมาตรฐานคลินิก (8 รายการ)
              </button>
            )}
            <button
              type="button"
              onClick={loadInventoryData}
              disabled={loading || busy}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              รีเฟรช
            </button>
            <button
              type="button"
              onClick={openCreateItemModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              เพิ่มวัสดุใหม่
            </button>
            <button
              type="button"
              disabled={items.length === 0}
              onClick={() => openTransactionModal(undefined, 'withdraw')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <ClipboardList className="w-4 h-4" />
              บันทึกเบิก-จ่ายประจำวัน
            </button>
          </div>
        </div>
      </div>

      {/* Low Stock / Expiry Alert Panel */}
      {inventorySummary.alertItems.length > 0 && (
        <section className="bg-amber-50/80 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <span>
                แจ้งเตือนวัสดุคงคลังต้องดำเนินการ ({inventorySummary.alertItems.length} รายการ)
                {inventorySummary.outOfStock > 0
                  ? ` · หมดสต็อก ${inventorySummary.outOfStock} รายการ`
                  : ''}
                {inventorySummary.lowStock > 0
                  ? ` · ใกล้หมด ${inventorySummary.lowStock} รายการ`
                  : ''}
                {inventorySummary.expiringSoon > 0
                  ? ` · ใกล้หมดอายุ ${inventorySummary.expiringSoon} รายการ`
                  : ''}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveSubView('stock');
                setStatusFilter((prev) => (prev === 'low_stock' ? 'all' : 'low_stock'));
              }}
              className="text-xs font-medium text-amber-800 dark:text-amber-300 hover:underline whitespace-nowrap shrink-0"
            >
              {statusFilter === 'low_stock' ? 'แสดงรายการทั้งหมด' : 'กรองดูรายการใกล้หมด/หมดสต็อก →'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {inventorySummary.alertItems.slice(0, 6).map((item) => (
              <div
                key={item.id || item.itemCode}
                className="bg-white dark:bg-slate-900 border border-amber-200/90 dark:border-amber-900/70 rounded-lg p-3 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    {item.name}
                  </div>
                  <div className="text-[11px] font-mono text-rose-700 dark:text-rose-400 mt-0.5 tabular-nums">
                    {item.itemCode} · {item.alertReason}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openTransactionModal(item.id || item.itemCode, 'restock')}
                  className="px-2.5 py-1.5 text-[11px] font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-md hover:bg-teal-100 dark:hover:bg-teal-900/60 whitespace-nowrap shrink-0"
                >
                  รับเข้าคลัง
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            รายการวัสดุและเครื่องมือ
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-3xl font-semibold font-mono text-slate-900 dark:text-slate-100 tabular-nums">
              {inventorySummary.totalItems.toLocaleString('th-TH')}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">รายการในคลัง</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            ใกล้หมด / หมดสต็อก
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span
              className={`text-3xl font-semibold font-mono tabular-nums ${
                inventorySummary.lowOrOutCount > 0
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {inventorySummary.lowOrOutCount.toLocaleString('th-TH')}
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
              หมด {inventorySummary.outOfStock} · ใกล้หมด {inventorySummary.lowStock}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            เบิก-จ่ายวันนี้ ({todayDate})
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-3xl font-semibold font-mono text-slate-900 dark:text-slate-100 tabular-nums">
              {inventorySummary.todayWithdraws.toLocaleString('th-TH')}
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
              เบิกใช้ {inventorySummary.todayWithdraws} · รับเข้า {inventorySummary.todayRestocks}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            มูลค่าวัสดุคงคลังโดยประมาณ
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-3xl font-semibold font-mono text-teal-700 dark:text-teal-400 tabular-nums">
              ฿{inventorySummary.totalValuation.toLocaleString('th-TH')}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">บาท</span>
          </div>
        </div>
      </div>

      {/* Main Content Card: Segmented Switch between Stock Balance & Daily Log */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveSubView('stock')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeSubView === 'stock'
                  ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              รายการวัสดุคงคลัง ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubView('ledger')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeSubView === 'ledger'
                  ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              บัญชีเบิก-จ่ายประจำวัน ({transactions.length})
            </button>
          </div>

          <button
            type="button"
            onClick={activeSubView === 'stock' ? handleExportStockCsv : handleExportLedgerCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/60 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            {activeSubView === 'stock' ? 'ส่งออกสต็อก (CSV)' : 'ส่งออกบัญชีเบิก-จ่าย (CSV)'}
          </button>
        </div>

        {activeSubView === 'stock' ? (
          <>
            {/* Filters */}
            <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60 dark:bg-slate-950/30">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <div className="relative min-w-[220px] flex-1 max-w-sm">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ค้นหารหัส / ชื่อวัสดุ / Lot / ตู้จัดเก็บ..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 focus:outline-none focus:border-teal-600"
                  />
                </div>

                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  aria-label="กรองตามหมวดหมู่วัสดุ"
                  className="px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 focus:outline-none focus:border-teal-600"
                >
                  <option value="all">ทุกหมวดหมู่ ({items.length})</option>
                  {INVENTORY_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(
                  [
                    ['all', 'ทั้งหมด'],
                    ['low_stock', `ใกล้หมด/หมด (${inventorySummary.lowOrOutCount})`],
                    ['expiring', `ใกล้หมดอายุ (${inventorySummary.expiringSoon})`],
                    ['normal', 'ปกติ'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setStatusFilter(id)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      statusFilter === id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Stock Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-2.5 px-4">รหัส / รายการวัสดุและเครื่องมือ</th>
                    <th className="py-2.5 px-4">หมวดหมู่</th>
                    <th className="py-2.5 px-4">จุดจัดเก็บ</th>
                    <th className="py-2.5 px-4 text-right">คงเหลือ / เกณฑ์เตือน</th>
                    <th className="py-2.5 px-4">วันหมดอายุ</th>
                    <th className="py-2.5 px-4">สถานะสต็อก</th>
                    <th className="py-2.5 px-4 text-right">ดำเนินการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {loading ? (
                    Array.from({ length: 4 }).map((_, idx) => (
                      <tr key={idx}>
                        <td colSpan={7} className="py-3 px-4">
                          <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
                        </td>
                      </tr>
                    ))
                  ) : filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500 dark:text-slate-400">
                        {items.length === 0
                          ? 'ยังไม่มีรายการวัสดุในคลัง — กด "เพิ่มวัสดุใหม่" หรือ "โหลดวัสดุมาตรฐานคลินิก" เพื่อเริ่มต้น'
                          : 'ไม่พบรายการวัสดุที่ตรงกับตัวกรองที่เลือก'}
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item) => {
                      const docId = item.id || item.itemCode;
                      const isOut = item.currentQty <= 0;
                      const isLow = item.currentQty > 0 && item.currentQty <= item.reorderPoint;
                      const daysExp = getDaysUntilExpiry(item.expiryDate);
                      const isExpiring = daysExp !== null && daysExp <= 60;

                      return (
                        <tr key={docId} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                          <td className="py-2.5 px-4">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {item.name}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {item.itemCode}
                              {item.lotNumber ? ` · Lot ${item.lotNumber}` : ''}
                              {item.unitCost ? ` · ฿${item.unitCost.toLocaleString('th-TH')}/${item.unit}` : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {item.category}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                            {item.storageLocation || '-'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                            <span
                              className={`font-semibold ${
                                isOut
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : isLow
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {item.currentQty.toLocaleString('th-TH')}
                            </span>{' '}
                            <span className="text-slate-400 dark:text-slate-500">
                              / {item.reorderPoint.toLocaleString('th-TH')} {item.unit}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                            <span
                              className={
                                isExpiring
                                  ? 'text-amber-700 dark:text-amber-400 font-medium'
                                  : 'text-slate-600 dark:text-slate-300'
                              }
                            >
                              {item.expiryDate || '-'}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            {isOut ? (
                              <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400 font-medium">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                หมดสต็อก
                              </span>
                            ) : isLow ? (
                              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                ใกล้หมด
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                พร้อมใช้งาน
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={isOut || busy}
                                onClick={() => openTransactionModal(docId, 'withdraw')}
                                className="px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded disabled:opacity-40 whitespace-nowrap"
                              >
                                เบิกใช้
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => openTransactionModal(docId, 'restock')}
                                className="px-2.5 py-1 text-[11px] font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded whitespace-nowrap"
                              >
                                รับเข้า
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditItemModal(item)}
                                title="แก้ไขข้อมูลวัสดุ"
                                className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {userRole === 'admin' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleDeleteItem(item)}
                                  title="ลบรายการวัสดุ"
                                  className="p-1.5 text-slate-400 hover:text-rose-700 dark:hover:text-rose-400 rounded"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <>
            {/* Daily Stock Transaction Filters */}
            <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60 dark:bg-slate-950/30">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <input
                  type="date"
                  value={ledgerDate}
                  disabled={ledgerShowAllDates}
                  onChange={(e) => {
                    setLedgerDate(e.target.value);
                    setLedgerShowAllDates(false);
                  }}
                  className="px-3 py-1.5 font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-50"
                />
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ledgerShowAllDates}
                    onChange={(e) => setLedgerShowAllDates(e.target.checked)}
                    className="accent-teal-700 rounded"
                  />
                  <span>แสดงรายการล่าสุดทั้งหมด</span>
                </label>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                พบ {transactions.length} รายการเคลื่อนไหวคลัง
              </div>
            </div>

            {/* Transaction Ledger Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-2.5 px-4">วันที่ / เวลา</th>
                    <th className="py-2.5 px-4">ประเภท</th>
                    <th className="py-2.5 px-4">รหัส / รายการวัสดุ</th>
                    <th className="py-2.5 px-4 text-right">จำนวน</th>
                    <th className="py-2.5 px-4 text-right">คงเหลือ (ก่อน → หลัง)</th>
                    <th className="py-2.5 px-4">ห้องตรวจ / ผู้เบิก</th>
                    <th className="py-2.5 px-4">เลขที่อ้างอิง / หมายเหตุ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {loading ? (
                    Array.from({ length: 4 }).map((_, idx) => (
                      <tr key={idx}>
                        <td colSpan={7} className="py-3 px-4">
                          <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
                        </td>
                      </tr>
                    ))
                  ) : transactions.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500 dark:text-slate-400">
                        ยังไม่มีบันทึกการเบิก-จ่ายวัสดุในวันที่เลือก
                      </td>
                    </tr>
                  ) : (
                    transactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {tx.txDate} {tx.txTime || ''}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {tx.txType === 'withdraw' ? (
                            <span className="inline-flex items-center gap-1 font-medium text-rose-700 dark:text-rose-400">
                              <ArrowUpCircle className="w-3.5 h-3.5" />
                              เบิกจ่าย
                            </span>
                          ) : tx.txType === 'restock' ? (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                              <ArrowDownCircle className="w-3.5 h-3.5" />
                              รับเข้าคลัง
                            </span>
                          ) : (
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              ปรับยอด
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {tx.itemName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {tx.itemCode}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                          <span
                            className={
                              tx.txType === 'withdraw'
                                ? 'text-rose-700 dark:text-rose-400'
                                : tx.txType === 'restock'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-slate-900 dark:text-slate-100'
                            }
                          >
                            {tx.txType === 'withdraw' ? '-' : tx.txType === 'restock' ? '+' : ''}
                            {tx.quantity.toLocaleString('th-TH')}
                          </span>{' '}
                          <span className="font-normal text-slate-500 dark:text-slate-400">
                            {tx.unit}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {tx.balanceBefore.toLocaleString('th-TH')} →{' '}
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {tx.balanceAfter.toLocaleString('th-TH')}
                          </span>
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="text-slate-800 dark:text-slate-200">{tx.departmentRoom}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {tx.requestedBy}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                          {tx.referenceDoc ? (
                            <span className="font-mono text-[11px] text-slate-800 dark:text-slate-200 mr-1.5">
                              {tx.referenceDoc}
                            </span>
                          ) : null}
                          {tx.note || (!tx.referenceDoc ? '-' : '')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Item Modal */}
      {showItemModal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowItemModal(false);
          }}
          className="fixed inset-0 z-50 bg-slate-950/75 overflow-y-auto p-4 flex items-center justify-center"
        >
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingItem ? `แก้ไขรายการวัสดุ: ${editingItem.itemCode}` : 'เพิ่มรายการวัสดุ / เครื่องมือใหม่'}
              </h3>
              <button
                type="button"
                onClick={() => setShowItemModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    รหัสวัสดุ (A-Z, 0-9, -, _) *
                  </span>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingItem)}
                    value={itemCode}
                    onChange={(e) => setItemCode(e.target.value)}
                    placeholder="เช่น MAT-COMP-A2"
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">หมวดหมู่ *</span>
                  <select
                    value={itemCategory}
                    onChange={(e) => setItemCategory(e.target.value as InventoryCategory)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {INVENTORY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  ชื่อวัสดุ / เวชภัณฑ์ / เครื่องมือทันตกรรม *
                </span>
                <input
                  type="text"
                  required
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="เช่น วัสดุอุดฟัน Composite Resin (Shade A2)"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </label>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">จำนวนคงเหลือ *</span>
                  <input
                    type="number"
                    min={0}
                    max={1000000}
                    required
                    value={itemQty}
                    onChange={(e) => setItemQty(e.target.value)}
                    className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">จุดเตือนสั่งซื้อ *</span>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    required
                    value={itemReorderPoint}
                    onChange={(e) => setItemReorderPoint(e.target.value)}
                    className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">หน่วยนับ *</span>
                  <input
                    type="text"
                    required
                    value={itemUnit}
                    onChange={(e) => setItemUnit(e.target.value)}
                    placeholder="หลอด / กล่อง"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">ราคา/หน่วย (บาท)</span>
                  <input
                    type="number"
                    min={0}
                    max={1000000}
                    value={itemUnitCost}
                    onChange={(e) => setItemUnitCost(e.target.value)}
                    className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Lot Number</span>
                  <input
                    type="text"
                    value={itemLotNumber}
                    onChange={(e) => setItemLotNumber(e.target.value)}
                    placeholder="LOT-26XX"
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">วันหมดอายุ</span>
                  <input
                    type="date"
                    value={itemExpiryDate}
                    onChange={(e) => setItemExpiryDate(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">จุดจัดเก็บ</span>
                  <select
                    value={itemLocation}
                    onChange={(e) => setItemLocation(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {INVENTORY_STORAGE_LOCATIONS.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowItemModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50"
                >
                  {busy ? 'กำลังบันทึก...' : editingItem ? 'บันทึกการแก้ไข' : 'เพิ่มวัสดุเข้าคลัง'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Daily Stock Withdrawal / Restock Transaction Modal */}
      {showTxModal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowTxModal(false);
          }}
          className="fixed inset-0 z-50 bg-slate-950/75 overflow-y-auto p-4 flex items-center justify-center"
        >
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                บันทึกการเบิก-จ่าย / รับเข้าคลังประจำวัน
              </h3>
              <button
                type="button"
                onClick={() => setShowTxModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitTransaction} className="p-5 space-y-4 text-xs">
              {/* Transaction Type Segmented Control */}
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(
                  [
                    ['withdraw', 'เบิกจ่ายใช้'],
                    ['restock', 'รับเข้าคลัง'],
                    ['adjust', 'ปรับยอดตรวจนับ'],
                  ] as const
                ).map(([tId, label]) => (
                  <button
                    key={tId}
                    type="button"
                    onClick={() => {
                      setTxType(tId);
                      if (tId === 'restock') setTxRoom('ห้องคลังทันตกรรม รพ.ดอนพุด');
                      if (tId === 'withdraw') setTxRoom(DENTAL_ROOMS[0]);
                    }}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      txType === tId
                        ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  เลือกรายการวัสดุ / เครื่องมือ *
                </span>
                <select
                  required
                  value={txItemId}
                  onChange={(e) => setTxItemId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  {items.map((item) => {
                    const id = item.id || item.itemCode;
                    return (
                      <option key={id} value={id}>
                        [{item.itemCode}] {item.name} (คงเหลือ {item.currentQty} {item.unit})
                      </option>
                    );
                  })}
                </select>
              </label>

              {selectedTxItem && (
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums">
                  <span>
                    คงเหลือปัจจุบัน: <strong>{selectedTxItem.currentQty}</strong> {selectedTxItem.unit}
                  </span>
                  <span
                    className={
                      projectedBalance < 0
                        ? 'text-rose-700 dark:text-rose-400 font-semibold'
                        : projectedBalance <= selectedTxItem.reorderPoint
                          ? 'text-amber-700 dark:text-amber-400 font-semibold'
                          : 'text-teal-700 dark:text-teal-400 font-semibold'
                    }
                  >
                    ยอดหลังบันทึก: {projectedBalance} {selectedTxItem.unit}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {txType === 'adjust'
                      ? `ยอดที่ตรวจนับได้จริง (${selectedTxItem?.unit || 'หน่วย'}) *`
                      : `จำนวน (${selectedTxItem?.unit || 'หน่วย'}) *`}
                  </span>
                  <input
                    type="number"
                    min={txType === 'adjust' ? 0 : 1}
                    max={1000000}
                    required
                    value={txQuantity}
                    onChange={(e) => setTxQuantity(e.target.value)}
                    className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">วันที่บันทึก *</span>
                  <input
                    type="date"
                    required
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    ห้องตรวจ / หน่วยงาน *
                  </span>
                  <select
                    value={txRoom}
                    onChange={(e) => setTxRoom(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {[...DENTAL_ROOMS, 'หน่วยจ่ายกลางปลอดเชื้อ (CSSD)', 'ห้องคลังทันตกรรม รพ.ดอนพุด', 'คลังพัสดุ รพ.ดอนพุด'].map(
                      (r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      )
                    )}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">ผู้เบิก / ผู้บันทึก *</span>
                  <input
                    type="text"
                    required
                    value={txRequestedBy}
                    onChange={(e) => setTxRequestedBy(e.target.value)}
                    placeholder="ชื่อทันตแพทย์หรือเจ้าหน้าที่"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    เลขที่ใบเบิก / PO (ถ้ามี)
                  </span>
                  <input
                    type="text"
                    value={txReferenceDoc}
                    onChange={(e) => setTxReferenceDoc(e.target.value)}
                    placeholder="เช่น REQ-691229-01"
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">หมายเหตุ</span>
                  <input
                    type="text"
                    value={txNote}
                    onChange={(e) => setTxNote(e.target.value)}
                    placeholder="รายละเอียดเพิ่มเติม"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowTxModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={busy || (txType === 'withdraw' && projectedBalance < 0)}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50"
                >
                  {busy ? 'กำลังบันทึก...' : 'ยืนยันบันทึกรายการ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
