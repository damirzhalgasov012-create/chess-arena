import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { defaultPieces } from 'react-chessboard';

export function Modal({ title, onClose, children, className = '' }: {
  title: ReactNode; onClose?: () => void; children: ReactNode; className?: string;
}) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    if (!box.current?.contains(previous)) box.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current?.(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); previous?.focus?.(); };
  }, []);
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div ref={box} className={`modal ${className}`} role="dialog" aria-modal="true" tabIndex={-1}
        aria-label={typeof title === 'string' ? title : undefined}>
        <div className="modal-head">
          <h2>{title}</h2>
          {onClose && <button className="icon-btn" onClick={onClose} aria-label={t('common.close')} title={t('common.close')}>✕</button>}
        </div>
        {children}
      </div>
    </div>
  );
}

export function Confirm({ text, onYes, onNo, yes, no }: {
  text: string; onYes: () => void; onNo: () => void; yes?: string; no?: string;
}) {
  const { t } = useTranslation();
  return (
    <Modal title={text} onClose={onNo} className="confirm">
      <div className="row">
        <button className="btn" onClick={onNo}>{no ?? t('common.no')}</button>
        <button className="btn primary" autoFocus onClick={onYes}>{yes ?? t('common.yes')}</button>
      </div>
    </Modal>
  );
}

const ToastCtx = createContext<(text: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ text: string; id: number } | null>(null);
  const show = useCallback((text: string) => setToast({ text, id: Date.now() }), []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);
  return (
    <ToastCtx value={show}>
      {children}
      <div className="toast-area" role="status">{toast && <div className="toast" key={toast.id}>{toast.text}</div>}</div>
    </ToastCtx>
  );
}

export const AVATARS = [
  'wN-green', 'bN-gold', 'wQ-purple', 'bQ-blue', 'wK-red', 'bK-green',
  'wR-blue', 'bR-red', 'wB-gold', 'bB-purple', 'wP-red', 'bP-blue',
];
/** Avatars are "<piece>-<colour>", drawn from the board's own piece set. */
export function Avatar({ id, size = 40 }: { id: string; size?: number }) {
  const [piece, color] = id.split('-');
  const Piece = defaultPieces[piece] ?? defaultPieces.wP;
  return <span className={`avatar av-${color}`} style={{ width: size, height: size }} aria-hidden="true"><Piece /></span>;
}

export function PieceIcon({ code }: { code: string }) {
  const Piece = defaultPieces[code];
  return Piece ? <Piece /> : null;
}

export function Toggle({ label, hint, checked, onChange }: {
  label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <label className="toggle">
      <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}
