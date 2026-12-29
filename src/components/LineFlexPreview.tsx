import React from 'react';
import { MessageSquare, CheckCircle2, Info } from 'lucide-react';

interface LineFlexPreviewProps {
  title: string;
  bodyText: string;
  hn: string;
  serviceType: string;
  deliveryMode: 'line_api' | 'preview_simulation';
  status: 'sent' | 'failed' | 'simulated';
  accentHex?: string;
}

export const LineFlexPreview: React.FC<LineFlexPreviewProps> = ({
  title,
  bodyText,
  hn,
  serviceType,
  deliveryMode,
  status,
  accentHex = '#0D9488',
}) => {
  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-900/70 p-4">
      <div className="flex items-center justify-between gap-3 mb-3 text-xs">
        <div className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
          <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <span>ตัวอย่างข้อความ LINE OA Flex Message</span>
        </div>
        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
          {status === 'sent' ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span className="text-emerald-700 dark:text-emerald-400 font-medium">ส่งผ่าน LINE API แล้ว</span>
            </>
          ) : (
            <>
              <Info className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span className="text-amber-700 dark:text-amber-400 font-medium">
                {deliveryMode === 'preview_simulation' ? 'โหมดจำลอง (Preview)' : 'ส่งไม่สำเร็จ'}
              </span>
            </>
          )}
        </div>
      </div>

      <div className="max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
        <div className="px-4 py-3 text-white" style={{ backgroundColor: accentHex }}>
          <div className="text-[11px] font-medium opacity-90">
            แผนกทันตกรรม โรงพยาบาลดอนพุด
          </div>
          <div className="text-sm font-semibold mt-0.5">{title}</div>
        </div>
        <div className="p-4 space-y-3">
          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{bodyText}</p>
          <div className="border-t border-slate-100 dark:border-slate-800 pt-2.5 space-y-1.5 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">เลขประจำตัวผู้ป่วย (HN)</span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{hn}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">รายการบริการ</span>
              <span className="text-slate-900 dark:text-slate-100 font-medium text-right">{serviceType}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
