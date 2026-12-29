import React from 'react';
import type { TreatmentRecord } from '../types/dental';

interface OdontogramChartProps {
  treatments: TreatmentRecord[];
  selectedTooth: string;
  onSelectTooth: (tooth: string) => void;
}

const UPPER_RIGHT = ['18', '17', '16', '15', '14', '13', '12', '11'];
const UPPER_LEFT = ['21', '22', '23', '24', '25', '26', '27', '28'];
const LOWER_RIGHT = ['48', '47', '46', '45', '44', '43', '42', '41'];
const LOWER_LEFT = ['31', '32', '33', '34', '35', '36', '37', '38'];

function getToothCategoryColor(history: TreatmentRecord[]): {
  stroke: string;
  fill: string;
  label: string;
} {
  if (history.length === 0) {
    return {
      stroke: 'border-slate-300 dark:border-slate-700',
      fill: 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200',
      label: '',
    };
  }
  const latest = history[0];
  if (latest.category === 'ถอนฟัน') {
    return {
      stroke: 'border-rose-400 dark:border-rose-500/70',
      fill: 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200',
      label: 'ถอน',
    };
  }
  if (latest.category === 'รักษารากฟัน') {
    return {
      stroke: 'border-amber-400 dark:border-amber-500/70',
      fill: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200',
      label: 'ราก',
    };
  }
  if (latest.category === 'อุดฟัน') {
    return {
      stroke: 'border-teal-500 dark:border-teal-500/70',
      fill: 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200',
      label: 'อุด',
    };
  }
  return {
    stroke: 'border-sky-400 dark:border-sky-500/70',
    fill: 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200',
    label: 'ตรวจ',
  };
}

export const OdontogramChart: React.FC<OdontogramChartProps> = ({
  treatments,
  selectedTooth,
  onSelectTooth,
}) => {
  const byTooth = React.useMemo(() => {
    const map = new Map<string, TreatmentRecord[]>();
    for (const t of treatments) {
      const num = (t.toothNumber || '').trim();
      if (!num || num === 'All' || num === '-') continue;
      const list = map.get(num) || [];
      list.push(t);
      map.set(num, list);
    }
    return map;
  }, [treatments]);

  const renderToothButton = (tooth: string, isUpper: boolean) => {
    const history = byTooth.get(tooth) || [];
    const isSelected = selectedTooth === tooth;
    const style = getToothCategoryColor(history);

    return (
      <button
        key={tooth}
        type="button"
        onClick={() => onSelectTooth(tooth)}
        title={`ฟันซี่ ${tooth}${history.length > 0 ? ` — ${history[0].procedureName}` : ''}`}
        className={`group flex flex-col items-center justify-between p-1.5 rounded-lg border transition-colors min-w-[42px] min-h-[58px] focus-visible:outline-2 focus-visible:outline-teal-600 ${
          isSelected
            ? 'border-teal-700 bg-teal-700 text-white shadow-sm dark:border-teal-500 dark:bg-teal-600'
            : `${style.stroke} ${style.fill} hover:border-teal-500 dark:hover:border-teal-400`
        }`}
      >
        {isUpper && (
          <span className="font-mono text-[11px] font-semibold tabular-nums leading-none">
            {tooth}
          </span>
        )}

        <svg
          viewBox="0 0 24 24"
          className={`w-5 h-5 my-0.5 ${
            isSelected
              ? 'text-teal-100'
              : 'text-slate-400 dark:text-slate-500 group-hover:text-teal-600 dark:group-hover:text-teal-400'
          }`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          aria-hidden="true"
        >
          <path d="M7 4.5C5 4.5 4 6.5 4 9c0 2.5 1 4.2 1.8 6.8.5 1.7 1.1 3.7 2.2 3.7.9 0 1.3-1.8 1.9-3.2.4-.9 1.2-1.3 2.1-1.3s1.7.4 2.1 1.3c.6 1.4 1 3.2 1.9 3.2 1.1 0 1.7-2 2.2-3.7C19 13.2 20 11.5 20 9c0-2.5-1-4.5-3-4.5-1.5 0-2.6.8-3.5 1.2a3.8 3.8 0 0 1-3 0C9.6 5.3 8.5 4.5 7 4.5Z" />
        </svg>

        {!isUpper && (
          <span className="font-mono text-[11px] font-semibold tabular-nums leading-none">
            {tooth}
          </span>
        )}

        <span
          className={`text-[10px] leading-none font-medium truncate max-w-full ${
            isSelected ? 'text-teal-100' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {history.length > 0 ? `${style.label} (${history.length})` : 'ปกติ'}
        </span>
      </button>
    );
  };

  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            แผนผังฟันมาตรฐาน (FDI Odontogram 32 ซี่)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            คลิกเลือกซี่ฟันเพื่อดูประวัติหรือบันทึกหัตถการลงในเวชระเบียน
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-teal-600" aria-hidden="true" />
            อุดฟัน
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" aria-hidden="true" />
            ถอนฟัน
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" aria-hidden="true" />
            รักษาราก
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => onSelectTooth('All')}
            className={`px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap transition-colors ${
              selectedTooth === 'All'
                ? 'bg-teal-700 text-white border-teal-700 dark:bg-teal-600 dark:border-teal-500'
                : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            ทั้งปาก (All)
          </button>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto pb-1">
        <div className="min-w-[720px] space-y-3">
          {/* Upper Arch */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <div className="grid grid-cols-8 gap-1.5">
              {UPPER_RIGHT.map((t) => renderToothButton(t, true))}
            </div>
            <div className="h-14 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
            <div className="grid grid-cols-8 gap-1.5">
              {UPPER_LEFT.map((t) => renderToothButton(t, true))}
            </div>
          </div>

          <div className="flex items-center gap-3 text-[11px] font-medium text-slate-400 dark:text-slate-500">
            <span className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
            <span>บนขวา (Q1) · บนซ้าย (Q2) / ล่างขวา (Q4) · ล่างซ้าย (Q3)</span>
            <span className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
          </div>

          {/* Lower Arch */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <div className="grid grid-cols-8 gap-1.5">
              {LOWER_RIGHT.map((t) => renderToothButton(t, false))}
            </div>
            <div className="h-14 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
            <div className="grid grid-cols-8 gap-1.5">
              {LOWER_LEFT.map((t) => renderToothButton(t, false))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
