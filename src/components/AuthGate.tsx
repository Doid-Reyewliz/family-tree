import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, Lock } from 'lucide-react';

interface AuthGateProps {
  onSignIn: (code: string) => Promise<{ ok: true } | { ok: false; error: string }>;
}

export function AuthGate({ onSignIn }: AuthGateProps) {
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
    <main className="min-h-screen canvas-paper-bg flex items-center justify-center p-4">
      <section className="w-full max-w-md rounded-2xl bg-[#FFFDF9] border border-[#E5DDD0] shadow-[0_20px_50px_-24px_rgba(31,42,36,0.22)] p-8">
        <div className="flex flex-col items-center text-center mb-7">
          <div className="w-14 h-14 rounded-full bg-[#F4EFE6] border border-[#DFD2BC] flex items-center justify-center mb-4 text-[#4F6B5A]">
            <Lock className="w-6 h-6" strokeWidth={1.75} />
          </div>
          <p className="text-xs uppercase tracking-[0.22em] text-[#8A7553] font-medium mb-1">
            Закрытый семейный архив
          </p>
          <h1 className="font-serif-heirloom text-3xl font-semibold text-[#1F2A24]">
            Семейное древо
          </h1>
          <p className="text-sm text-[#5A645E] mt-2 leading-relaxed">
            Введите семейный код, чтобы открыть и дополнять историю нашей семьи.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="family-code-input"
              className="block text-sm font-medium text-[#2E3A33] mb-1.5"
            >
              Семейный код
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#8A7553] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="family-code-input"
                type={showCode ? 'text' : 'password'}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                autoComplete="current-password"
                placeholder="Введите код доступа"
                className="w-full pl-10 pr-11 py-3 rounded-xl border border-[#DDD3C3] bg-[#FAF7F2]/60 text-[#1F2A24] placeholder:text-[#969D98] focus:outline-none focus:ring-2 focus:ring-[#4F6B5A]/30 focus:border-[#4F6B5A] transition"
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShowCode((v) => !v)}
                aria-label={showCode ? 'Скрыть код' : 'Показать код'}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#6C7770] hover:text-[#1F2A24]"
              >
                {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="text-sm text-[#A63D33] bg-[#FDF2F0] border border-[#F0CFCB] rounded-lg px-3.5 py-2.5"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-4 rounded-xl bg-[#4F6B5A] hover:bg-[#3B5244] disabled:opacity-60 text-[#FFFDF9] font-medium transition shadow-sm cursor-pointer"
          >
            {submitting ? 'Проверяем код…' : 'Войти'}
          </button>
        </form>
      </section>
    </main>
  );
}
