import type { Metadata } from 'next';
import { ResetPasswordRequestForm } from '@/components/auth/reset-password-request-form';

export const metadata: Metadata = { title: 'Reset password' };

export default function ResetPasswordPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Reset your password</h1>
        <p className="mt-1 text-sm text-slate-600">
          Enter your email. If an account exists, you get a reset link.
        </p>
      </div>
      <ResetPasswordRequestForm />
    </div>
  );
}
