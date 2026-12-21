import { useState, type ChangeEvent } from 'react';
import { AlertTriangle, Download, Upload, X } from 'lucide-react';
import { validateBackupPayload } from '../domain/graph';
import type { BackupPayloadV1, FamilyTreeData } from '../domain/types';

interface BackupModalProps {
  data: FamilyTreeData;
  onClose: () => void;
  onRestore: (payload: BackupPayloadV1) => Promise<void>;
}

export function BackupModal({ data, onClose, onRestore }: BackupModalProps) {
  const [pendingPayload, setPendingPayload] = useState<BackupPayloadV1 | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  const handleDownload = () => {
    const payload: BackupPayloadV1 = {
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: {
        familyTitle: data.settings.familyTitle,
        rootPersonId: data.settings.rootPersonId,
      },
      people: data.people,
      relationships: data.relationships,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `family-tree-${dateStamp}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleFilePick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setPendingPayload(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const check = validateBackupPayload(parsed);
      if (!check.ok) {
        setError(check.reason);
        return;
      }
      setPendingPayload(check.payload);
    } catch {
      setError('Не удалось прочитать JSON-файл — проверьте, что файл не повреждён');
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingPayload) return;
    setRestoring(true);
    setError(null);
    try {
      await onRestore(pendingPayload);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка при восстановлении копии');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--backdrop)] backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Резервная копия семейного древа"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[var(--bg-card)] border border-[var(--border-warm)] rounded-2xl shadow-2xl p-6 space-y-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-serif-heirloom text-2xl font-semibold text-[var(--ink-primary)]">
            Резервная копия
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] p-4 space-y-2.5">
          <p className="text-sm font-medium text-[var(--ink-primary)]">Скачать снимок древа (JSON)</p>
          <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
            Сохранит все карточки ({data.people.length}), истории и родственные связи ({data.relationships.length}). Сами файлы фотографий остаются в защищённом хранилище Supabase.
          </p>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-dark)] text-white text-xs font-medium transition cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Скачать JSON-копию
          </button>
        </div>

        <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] p-4 space-y-3">
          <p className="text-sm font-medium text-[var(--ink-primary)]">Восстановить из JSON-копии</p>
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--border-input)] bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)] text-xs font-medium text-[var(--ink-secondary)] cursor-pointer">
            <Upload className="w-4 h-4 text-[var(--accent-sage)]" />
            <span>Выбрать JSON-файл</span>
            <input
              type="file"
              accept="application/json,.json"
              aria-label="Выбрать JSON-файл"
              onChange={handleFilePick}
              className="sr-only"
            />
          </label>

          {error && (
            <p
              role="alert"
              className="text-xs text-[var(--danger-text)] bg-[var(--danger-bg)] border border-[var(--danger-border)] rounded-lg px-3 py-2"
            >
              {error}
            </p>
          )}

          {pendingPayload && (
            <div className="rounded-xl bg-[var(--badge-warm-bg)] border border-[var(--badge-warm-border)] p-3.5 space-y-2.5">
              <div className="flex items-start gap-2 text-xs text-[var(--badge-warm-text)]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong>Внимание:</strong> текущее древо будет полностью заменено файлом «{pendingPayload.settings.familyTitle}» ({pendingPayload.people.length} чел., {pendingPayload.relationships.length} связей). Если в новом проекте нет старых файлов фото, вместо них аккуратно отобразятся монограммы.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={restoring}
                  onClick={handleConfirmRestore}
                  className="px-3.5 py-1.5 rounded-lg bg-[var(--danger-solid)] hover:bg-[var(--danger-solid-hover)] text-white text-xs font-medium cursor-pointer"
                >
                  {restoring ? 'Восстанавливаем…' : 'Заменить древо'}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingPayload(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-[var(--border-input)] bg-[var(--bg-card)] text-xs text-[var(--ink-secondary)] cursor-pointer"
                >
                  Отмена
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
