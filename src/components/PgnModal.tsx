import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { parsePgn } from '../game/chess.ts';
import { isStandPgn, readStandPgn } from '../stand/game.ts';
import { Modal } from './ui.tsx';

export function ExportPgn({ pgn, onClose }: { pgn: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pgn);
    } catch {
      const area = document.querySelector<HTMLTextAreaElement>('#pgn-export');
      area?.select();
      document.execCommand('copy');
    }
    setCopied(true);
  };
  return (
    <Modal title={t('pgn.exportTitle')} onClose={onClose}>
      <textarea id="pgn-export" readOnly rows={12} value={pgn} aria-label="PGN" onFocus={(e) => e.target.select()} />
      <button className="btn primary" onClick={copy}>{copied ? t('common.copied') : t('common.copy')}</button>
    </Modal>
  );
}

export function ImportPgn({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  return (
    <Modal title={t('pgn.importTitle')} onClose={onClose}>
      <form onSubmit={(e) => {
        e.preventDefault();
        if (!(isStandPgn(text) ? readStandPgn(text) : parsePgn(text))) return setBad(true);
        onClose();
        navigate('/review', { state: { pgn: text } });
      }}>
        <textarea autoFocus rows={12} value={text} placeholder={t('pgn.placeholder')} aria-label="PGN"
          onChange={(e) => { setText(e.target.value); setBad(false); }} />
        {bad && <p className="error" role="alert">{t('pgn.invalid')}</p>}
        <button className="btn primary" disabled={!text.trim()}>{t('pgn.load')}</button>
      </form>
    </Modal>
  );
}
