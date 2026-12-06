import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Check, Languages, LockKeyhole, ShieldCheck } from 'lucide-react';
import { authorizeGroup, syncNow } from '../lib/sync';
import { changeAppLanguage } from '../i18n/i18n';

const LANGUAGES = [
  { code: 'hi', label: 'हिन्दी' },
  { code: 'sat', label: 'ᱥᱟᱱᱛᱟᱲᱤ' },
  { code: 'ho', label: 'ᱦᱳ (Ho)' },
  { code: 'unr', label: 'ᱢᱩᱱᱰᱟᱨᱤ' },
  { code: 'en', label: 'English' }
];

export default function JoinGroup({ onComplete }) {
  const { t, i18n } = useTranslation();
  const [step, setStep] = useState(1);
  const [shgCode, setShgCode] = useState('123456');
  const [pin, setPin] = useState('');
  const [authorizedGroup, setAuthorizedGroup] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleJoin = async (event) => {
    event.preventDefault();
    if (loading) return;
    if (!/^\d{6}$/.test(shgCode)) {
      setError(t('groupJoin.invalidId', { defaultValue: 'Enter the 6-digit SHG ID.' }));
      return;
    }
    if (!authorizedGroup && !/^\d{6,12}$/.test(pin)) {
      setError(t('groupJoin.invalidPin', { defaultValue: 'Enter the group PIN (6-12 digits).' }));
      return;
    }

    setLoading(true);
    setError('');
    try {
      const group = authorizedGroup || await authorizeGroup(shgCode, pin);
      setAuthorizedGroup(group);
      const result = await syncNow();
      if (!result.success) {
        if (result.unauthorized) setAuthorizedGroup(null);
        throw new Error(result.error || result.reason || 'Unable to sync group data.');
      }
      onComplete(group);
    } catch (joinError) {
      setError(joinError.message || t('groupJoin.joinFailed', { defaultValue: 'Could not join this SHG. Check your connection and try again.' }));
    } finally {
      setLoading(false);
    }
  };

  const handleLanguageSelect = async (language) => {
    try {
      await changeAppLanguage(language);
      setStep(2);
      setError('');
    } catch {
      setError(t('groupJoin.languageFailed', { defaultValue: 'Could not change language. Please try again.' }));
    }
  };

  return (
    <main className="min-h-[100dvh] bg-[#FFF9F0] px-4 py-8 flex items-center justify-center">
      <section className="w-full max-w-md rounded-[28px] bg-white p-5 sm:p-7 shadow-xl border border-emerald-100">
        <div className="text-center mb-6">
          <img src="/logo.png" alt="SakhiNidhi" className="w-16 h-16 mx-auto mb-3 rounded-full bg-white object-contain" />
          <h1 className="text-2xl font-black text-[#165A3E]">सखीनिधि · SakhiNidhi</h1>
          <p className="mt-1 text-sm font-semibold text-slate-500">
            {step === 1
              ? t('onboarding.select_lang_title', { defaultValue: 'Select your language' })
              : t('groupJoin.title', { defaultValue: 'Join your SHG' })}
          </p>
        </div>

        {step === 1 ? (
          <div className="space-y-2">
            {LANGUAGES.map((language) => (
              <button
                type="button"
                key={language.code}
                onClick={() => handleLanguageSelect(language.code)}
                className={`w-full min-h-12 rounded-xl border-2 px-4 flex items-center justify-between font-bold ${
                  i18n.language?.startsWith(language.code) ? 'border-[#165A3E] bg-emerald-50 text-[#165A3E]' : 'border-slate-200 text-slate-700'
                }`}
              >
                <span className="flex items-center gap-2"><Languages size={17} />{language.label}</span>
                {i18n.language?.startsWith(language.code) ? <Check size={18} /> : null}
              </button>
            ))}
          </div>
        ) : (
          <form onSubmit={handleJoin} className="space-y-4">
            <p className="text-sm leading-6 text-slate-600">
              {t('groupJoin.description', { defaultValue: 'Enter your SHG ID and its private group PIN to connect this device to the shared account.' })}
            </p>
            <label className="block">
              <span className="mb-1 block text-sm font-extrabold text-slate-700">
                {t('groupJoin.shgId', { defaultValue: 'SHG ID' })}
              </span>
              <input
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                value={shgCode}
                onChange={(event) => setShgCode(event.target.value.replace(/\D/g, ''))}
                className="min-h-12 w-full rounded-xl border-2 border-slate-200 px-4 text-lg font-bold tracking-widest focus:border-[#165A3E] focus:outline-none"
                aria-label={t('groupJoin.shgId', { defaultValue: 'SHG ID' })}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-extrabold text-slate-700">
                {t('groupJoin.pin', { defaultValue: 'Shared group PIN' })}
              </span>
              <span className="relative block">
                <LockKeyhole size={17} className="absolute left-4 top-4 text-slate-400" />
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="current-password"
                  maxLength={12}
                  value={pin}
                  onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
                  disabled={Boolean(authorizedGroup)}
                  className="min-h-12 w-full rounded-xl border-2 border-slate-200 pl-11 pr-4 text-lg font-bold tracking-widest focus:border-[#165A3E] focus:outline-none disabled:bg-slate-100"
                  aria-label={t('groupJoin.pin', { defaultValue: 'Shared group PIN' })}
                />
              </span>
            </label>
            <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">
              <ShieldCheck size={17} className="mt-0.5 shrink-0" />
              <span>{t('groupJoin.securityNote', { defaultValue: 'The SHG ID identifies the group; the PIN protects private member, CKYC, and account data. Do not share the PIN publicly.' })}</span>
            </div>
            {error ? <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p> : null}
            <button
              type="submit"
              disabled={loading}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#165A3E] px-4 font-extrabold text-white disabled:opacity-60"
            >
              {loading ? t('groupJoin.connecting', { defaultValue: 'Connecting...' }) : t('groupJoin.join', { defaultValue: 'Join and sync' })}
              {!loading ? <ArrowRight size={18} /> : null}
            </button>
          </form>
        )}

        {step === 2 ? (
          <button type="button" onClick={() => setStep(1)} className="mt-4 w-full text-center text-sm font-bold text-slate-500">
            {t('common.back', { defaultValue: 'Back' })}
          </button>
        ) : null}
      </section>
    </main>
  );
}
