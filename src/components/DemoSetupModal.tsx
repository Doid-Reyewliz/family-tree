import { X } from 'lucide-react';

interface DemoSetupModalProps {
  onClose: () => void;
}

export function DemoSetupModal({ onClose }: DemoSetupModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1F2A24]/35 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Подключение Supabase"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-[#FFFDF9] border border-[#E5DDD0] rounded-2xl shadow-2xl p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.16em] text-[#8A7553]">
              Демо-режим (локально в браузере)
            </p>
            <h2 className="font-serif-heirloom text-2xl font-semibold text-[#1F2A24]">
              Как включить общий доступ для семьи
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="p-1.5 rounded-lg text-[#5A645E] hover:bg-[#F4EFE6] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-[#4A554F] leading-relaxed">
          Сейчас сайт показывает пример семьи из 4 поколений (включая прабабушку Прасковью без фото) и сохраняет правки только на этом устройстве. Чтобы родственники редактировали древо вместе в реальном времени и входили по семейному коду:
        </p>

        <ol className="list-decimal list-inside space-y-2 text-sm text-[#2E3A33]">
          <li>
            Создайте бесплатный проект на <strong>supabase.com</strong> (карта не нужна).
          </li>
          <li>
            В <strong>SQL Editor</strong> выполните файл <code className="px-1.5 py-0.5 rounded bg-[#F4EFE6] text-xs">supabase/schema.sql</code> из репозитория.
          </li>
          <li>
            В <strong>Authentication → Users → Add user</strong> создайте пользователя{' '}
            <code className="px-1.5 py-0.5 rounded bg-[#F4EFE6] text-xs">family@familytree.local</code> и задайте ему пароль — это и будет ваш <strong>Семейный код</strong>.
          </li>
          <li>
            В GitHub репозитории добавьте секреты Actions:{' '}
            <code className="px-1.5 py-0.5 rounded bg-[#F4EFE6] text-xs">VITE_SUPABASE_URL</code> и{' '}
            <code className="px-1.5 py-0.5 rounded bg-[#F4EFE6] text-xs">VITE_SUPABASE_ANON_KEY</code>, затем перезапустите деплой GitHub Pages.
          </li>
        </ol>

        <p className="text-xs text-[#6C7770]">
          Как только секреты заданы, Демо-режим полностью отключается — без семейного кода никто не увидит ни имён, ни фотографий.
        </p>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#4F6B5A] hover:bg-[#3B5244] text-white text-sm font-medium cursor-pointer"
          >
            Понятно
          </button>
        </div>
      </div>
    </div>
  );
}
