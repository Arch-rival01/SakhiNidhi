import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Check,
  Crown,
  FileCheck2,
  Languages,
  LockKeyhole,
  ShieldCheck,
  UserRound,
  Users,
  Wallet
} from 'lucide-react';
import { authorizeGroup, syncNow } from '../lib/sync';
import { changeAppLanguage } from '../i18n/i18n';
import {
  ROLE_OPTIONS,
  isPrivilegedRole
} from '../lib/demoAccess';

const LANGUAGES = [
  { code: 'hi', label: 'हिन्दी' },
  { code: 'sat', label: 'ᱥᱟᱱᱛᱟᱲᱤ' },
  { code: 'ho', label: 'ᱦᱳ (Ho)' },
  { code: 'unr', label: 'ᱢᱩᱱᱰᱟᱨᱤ' },
  { code: 'en', label: 'English' }
];

const ROLE_ICONS = {
  president: Crown,
  treasurer: Wallet,
  sachiv: FileCheck2,
  member: Users
};

export default function JoinGroup({ onComplete }) {
  const { t, i18n } = useTranslation();
  const [step, setStep] = useState(1);
  const [shgCode, setShgCode] = useState('');
  const [pin, setPin] = useState('');
  const [selectedRole, setSelectedRole] = useState(null);
  const [roleId, setRoleId] = useState('');
  const [rolePassword, setRolePassword] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberPin, setMemberPin] = useState('');
  const [authorizedGroup, setAuthorizedGroup] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLanguageSelect = async (language) => {
    try {
      await changeAppLanguage(language);
      setStep(2);
      setError('');
    } catch {
      setError(t('groupJoin.languageFailed', { defaultValue: 'Could not change language. Please try again.' }));
    }
  };

  const handleCredentialsContinue = (event) => {
    event.preventDefault();
    if (loading) return;
    if (!/^\d{6}$/.test(shgCode)) {
      setError(t('groupJoin.invalidId', { defaultValue: 'Enter the 6-digit SHG ID.' }));
      return;
    }
    if (!/^\d{6,12}$/.test(pin)) {
      setError(t('groupJoin.invalidPin', { defaultValue: 'Enter the group PIN (6-12 digits).' }));
      return;
    }
    setError('');
    setSelectedRole(null);
    setStep(3);
  };

  const handleSelectRole = (option) => {
    setSelectedRole(option);
    setRoleId('');
    setRolePassword('');
    setMemberName('');
    setMemberPin('');
    setError('');
  };

  const handleJoin = async (option = selectedRole) => {
    if (loading) return;
    const role = option?.role || 'member';
    if (role !== 'member') {
      if (!roleId.trim() || !rolePassword) {
        setError(t('groupJoin.roleCredentialsRequired', { defaultValue: 'Enter your role ID and password.' }));
        return;
      }
    } else if (!memberName.trim() || !/^\d{6,12}$/.test(memberPin)) {
      setError(t('groupJoin.memberCredentialsRequired', {
        defaultValue: 'Enter your name as registered and the personal PIN given by the President.'
      }));
      return;
    }

    setLoading(true);
    setError('');
    try {
      const group = authorizedGroup || await authorizeGroup(shgCode, pin, {
        role,
        roleId,
        rolePassword,
        memberName,
        memberPin
      });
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

  const roleLabel = (option) => (
    i18n.language?.startsWith('hi') ? option.nativeLabel : option.label
  );

  return (
    <main className="min-h-[100dvh] bg-[#FFF9F0] px-4 py-8 flex items-center justify-center">
      <section className="w-full max-w-md rounded-[28px] bg-white p-5 sm:p-7 shadow-xl border border-emerald-100">
        <div className="text-center mb-6">
          <img src="/logo.png" alt="SakhiNidhi" className="w-16 h-16 mx-auto mb-3 rounded-full bg-white object-contain" />
          <h1 className="text-2xl font-black text-[#165A3E]">सखीनिधि · SakhiNidhi</h1>
          <p className="mt-1 text-sm font-semibold text-slate-500">
            {step === 1
              ? t('onboarding.select_lang_title', { defaultValue: 'Select your language' })
              : step === 2
                ? t('groupJoin.title', { defaultValue: 'Join your SHG' })
                : t('groupJoin.chooseRole', { defaultValue: 'How are you entering?' })}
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
        ) : step === 2 ? (
          <form onSubmit={handleCredentialsContinue} className="space-y-4">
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
                  className="min-h-12 w-full rounded-xl border-2 border-slate-200 pl-11 pr-4 text-lg font-bold tracking-widest focus:border-[#165A3E] focus:outline-none"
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
              {t('groupJoin.continue', { defaultValue: 'Continue' })}
              <ArrowRight size={18} />
            </button>
            <button type="button" onClick={() => setStep(1)} className="w-full text-center text-sm font-bold text-slate-500">
              {t('common.back', { defaultValue: 'Back' })}
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <p className="text-sm leading-6 text-slate-600">
              {t('groupJoin.roleDescription', { defaultValue: 'Choose the post you hold in this SHG. President, Treasurer, and Sachiv need their own private ID and password.' })}
            </p>

            {!selectedRole ? (
              <div className="space-y-2">
                {ROLE_OPTIONS.map((option) => {
                  const Icon = ROLE_ICONS[option.role] || UserRound;
                  return (
                    <button
                      type="button"
                      key={option.role}
                      onClick={() => handleSelectRole(option)}
                      disabled={loading}
                      className="flex min-h-14 w-full items-center gap-3 rounded-xl border-2 border-slate-200 px-4 py-2 text-left disabled:opacity-60"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-[#165A3E]">
                        <Icon size={18} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-extrabold text-slate-800">{roleLabel(option)}</span>
                        <span className="block text-[11px] font-medium text-slate-500">{option.description}</span>
                      </span>
                      <ArrowRight size={17} className="shrink-0 text-slate-400" />
                    </button>
                  );
                })}
              </div>
            ) : !isPrivilegedRole(selectedRole.role) ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  handleJoin(selectedRole);
                }}
                className="space-y-3"
              >
                <div className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-extrabold text-[#165A3E]">
                  {t('groupJoin.enteringAs', { defaultValue: 'Entering as {{role}}', role: roleLabel(selectedRole) })}
                </div>
                <p className="text-xs leading-5 text-slate-500">
                  {t('groupJoin.memberLoginHint', {
                    defaultValue: 'Use the name registered by your President and your own private member PIN.'
                  })}
                </p>
                <label className="block">
                  <span className="mb-1 block text-sm font-extrabold text-slate-700">
                    {t('groupJoin.memberName', { defaultValue: 'Your registered member name' })}
                  </span>
                  <input
                    autoComplete="name"
                    value={memberName}
                    onChange={(event) => setMemberName(event.target.value)}
                    className="min-h-12 w-full rounded-xl border-2 border-slate-200 px-4 text-base font-bold tracking-wide focus:border-[#165A3E] focus:outline-none"
                    aria-label={t('groupJoin.memberName', { defaultValue: 'Your registered member name' })}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-extrabold text-slate-700">
                    {t('groupJoin.memberPin', { defaultValue: 'Personal member PIN' })}
                  </span>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={12}
                    autoComplete="current-password"
                    value={memberPin}
                    onChange={(event) => setMemberPin(event.target.value.replace(/\D/g, '').slice(0, 12))}
                    className="min-h-12 w-full rounded-xl border-2 border-slate-200 px-4 text-base font-bold tracking-widest focus:border-[#165A3E] focus:outline-none"
                    aria-label={t('groupJoin.memberPin', { defaultValue: 'Personal member PIN' })}
                  />
                </label>
                {error ? <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p> : null}
                <button
                  type="submit"
                  disabled={loading}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#165A3E] px-4 font-extrabold text-white disabled:opacity-60"
                >
                  {loading
                    ? t('groupJoin.connecting', { defaultValue: 'Connecting...' })
                    : t('groupJoin.enterAsMember', { defaultValue: 'Continue as member' })}
                  {!loading ? <ArrowRight size={18} /> : null}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRole(null);
                    setMemberName('');
                    setMemberPin('');
                    setError('');
                  }}
                  className="w-full text-center text-sm font-bold text-slate-500"
                >
                  {t('groupJoin.chooseDifferentRole', { defaultValue: 'Choose a different role' })}
                </button>
              </form>
            ) : (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  handleJoin(selectedRole);
                }}
                className="space-y-3"
              >
                <div className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-extrabold text-[#165A3E]">
                  {t('groupJoin.enteringAs', { defaultValue: 'Entering as {{role}}', role: roleLabel(selectedRole) })}
                </div>
                <label className="block">
                  <span className="mb-1 block text-sm font-extrabold text-slate-700">
                    {t('groupJoin.roleId', { defaultValue: 'Role ID' })}
                  </span>
                  <input
                    autoComplete="username"
                    value={roleId}
                    onChange={(event) => setRoleId(event.target.value)}
                    className="min-h-12 w-full rounded-xl border-2 border-slate-200 px-4 text-base font-bold tracking-wide focus:border-[#165A3E] focus:outline-none"
                    aria-label={t('groupJoin.roleId', { defaultValue: 'Role ID' })}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-extrabold text-slate-700">
                    {t('groupJoin.rolePassword', { defaultValue: 'Role password' })}
                  </span>
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={rolePassword}
                    onChange={(event) => setRolePassword(event.target.value)}
                    className="min-h-12 w-full rounded-xl border-2 border-slate-200 px-4 text-base font-bold tracking-wide focus:border-[#165A3E] focus:outline-none"
                    aria-label={t('groupJoin.rolePassword', { defaultValue: 'Role password' })}
                  />
                </label>
                {error ? <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p> : null}
                <button
                  type="submit"
                  disabled={loading}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#165A3E] px-4 font-extrabold text-white disabled:opacity-60"
                >
                  {loading
                    ? t('groupJoin.connecting', { defaultValue: 'Connecting...' })
                    : t('groupJoin.enterAsRole', { defaultValue: 'Enter as {{role}}', role: roleLabel(selectedRole) })}
                  {!loading ? <ArrowRight size={18} /> : null}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRole(null);
                    setRolePassword('');
                    setError('');
                  }}
                  className="w-full text-center text-sm font-bold text-slate-500"
                >
                  {t('groupJoin.chooseDifferentRole', { defaultValue: 'Choose a different role' })}
                </button>
              </form>
            )}

            {!selectedRole ? (
              <button
                type="button"
                onClick={() => {
                  setStep(2);
                  setError('');
                }}
                className="w-full text-center text-sm font-bold text-slate-500"
              >
                {t('common.back', { defaultValue: 'Back' })}
              </button>
            ) : null}
          </div>
        )}
      </section>
    </main>
  );
}
