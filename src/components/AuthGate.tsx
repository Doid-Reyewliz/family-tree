import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, Lock, Moon, Sun } from 'lucide-react';
import type { Theme } from '../hooks/useTheme';

interface AuthGateProps {
  theme: Theme;
  onToggleTheme: () => void;
  onSignIn: (code: string) => Promise<{ ok: true } | { ok: false; error: string }>;
}

export function AuthGate({ theme, onToggleTheme, onSignIn }: AuthGateProps) {
  const [code, setCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await onSignIn(code);
      if (!res.ok) {
        setError(res.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="relative min-h-screen canvas-paper-bg flex items-center justify-center p-4">
      <button
        type="button"
        onClick={onToggleTheme}
        aria-label={theme === 'dark' ? 'Переключить на светлую тему' : 'Переключить на тёмную тему'}
        title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
        className="absolute top-4 right-4 p-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-warm)] text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] transition shadow-xs cursor-pointer"
      >
        {theme === 'dark' ? <Sun className="w-4 h-4 text-[var(--accent-gold)]" /> : <Moon className="w-4 h-4" />}
      </button>

      <section className="w-full max-w-md rounded-2xl bg-[var(--bg-card)] border border-[var(--border-warm)] shadow-[0_20px_50px_-24px_rgba(0,0,0,0.35)] p-8">
        <div className="flex flex-col items-center text-center mb-7">
          <div className="w-14 h-14 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-input)] flex items-center justify-center mb-4 text-[var(--accent-sage)]">
            <Lock className="w-6 h-6" strokeWidth={1.75} />
          </div>
          <p className="text-xs uppercase tracking-[0.22em] text-[var(--ink-gold)] font-medium mb-1">
            Закрытый семейный архив
          </p>
          <h1 className="font-serif-heirloom text-3xl font-semibold text-[var(--ink-primary)]">
            Семейное древо
          </h1>
          <p className="text-sm text-[var(--ink-muted)] mt-2 leading-relaxed">
            Введите семейный код, чтобы открыть и дополнять историю нашей семьи.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="family-code-input"
              className="block text-sm font-medium text-[var(--ink-secondary)] mb-1.5"
            >
              Семейный код
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[var(--ink-gold)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="family-code-input"
                type={showCode ? 'text' : 'password'}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                autoComplete="current-password"
                placeholder="Введите код доступа"
                className="w-full pl-10 pr-11 py-3 rounded-xl border border-[var(--border-input)] bg-[var(--bg-input)] text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-sage)]/30 focus:border-[var(--accent-sage)] transition"
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShowCode((v) => !v)}
                aria-label={showCode ? 'Скрыть код' : 'Показать код'}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              >
                {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="text-sm text-[var(--danger-text)] bg-[var(--danger-bg)] border border-[var(--danger-border)] rounded-lg px-3.5 py-2.5"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-4 rounded-xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-dark)] disabled:opacity-60 text-[#FFFDF9] font-medium transition shadow-sm cursor-pointer"
          >
            {submitting ? 'Проверяем код…' : 'Войти'}
          </button>
        </form>
      </section>
    </main>
  );
}
