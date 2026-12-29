import React from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Printer, QrCode, X } from 'lucide-react';

interface QrCheckinPosterModalProps {
  open: boolean;
  onClose: () => void;
  defaultRoom?: string;
}

export const QrCheckinPosterModal: React.FC<QrCheckinPosterModalProps> = ({
  open,
  onClose,
}) => {
  const [qrDataUrl, setQrDataUrl] = React.useState<string>('');
  const [copied, setCopied] = React.useState(false);

  const checkinUrl = React.useMemo(() => {
    if (typeof window === 'undefined') return '/?view=patient&checkin=1';
    return `${window.location.origin}/?view=patient&checkin=1`;
  }, []);

  React.useEffect(() => {
    if (!open) return;
    let active = true;
    QRCode.toDataURL(checkinUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, checkinUrl]);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(checkinUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-poster-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full overflow-hidden shadow-xl">
        <div className="no-print px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <h2
              id="qr-poster-title"
              className="text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              ป้ายสแกน QR เช็กอินหน้าห้องฟัน (Self Check-in)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง QR เช็กอิน"
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Printable Kiosk Poster Card */}
          <div className="border border-slate-200 dark:border-slate-700 rounded-xl p-6 bg-slate-50 dark:bg-slate-950 text-center space-y-4">
            <div className="space-y-1">
              <div className="text-xs font-medium text-teal-700 dark:text-teal-400">
                แผนกทันตกรรม โรงพยาบาลดอนพุด · จันทร์–ศุกร์ 08:30–16:00 น.
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                สแกน QR เพื่อเช็กอินเข้าคิวและคัดกรองความเสี่ยง
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                กรุณากรอกประวัติแพ้ยา โรคประจำตัว และอาการเบื้องต้นก่อนเข้าห้องตรวจ
              </p>
            </div>

            <div className="inline-flex items-center justify-center p-4 bg-white rounded-xl border border-slate-200">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="QR Code เช็กอินและคัดกรองความเสี่ยงแผนกทันตกรรม รพ.ดอนพุด"
                  className="w-52 h-52"
                />
              ) : (
                <div className="w-52 h-52 flex items-center justify-center text-xs text-slate-400">
                  กำลังสร้าง QR Code...
                </div>
              )}
            </div>

            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono break-all">
              {checkinUrl}
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleCopyUrl}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>คัดลอกลิงก์แล้ว</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>คัดลอกลิงก์เช็กอิน</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-2">
              <a
                href={checkinUrl}
                target="_blank"
                rel="noreferrer"
                className="px-3.5 py-2 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/60 whitespace-nowrap shrink-0"
              >
                ทดสอบหน้าเช็กอินผู้ป่วย
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>พิมพ์ป้ายตั้งโต๊ะ</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
