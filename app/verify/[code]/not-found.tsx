// Shown instead of a verification page while the verification links are switched off (see lib/verifySwitch.ts): a plain "wrong link" error.
export const metadata = { title: 'Invalid link', robots: { index: false, follow: false } };

export default function VerifyNotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center p-5" style={{ background: '#fff' }} data-testid="verify-invalid">
      <div className="text-center" style={{ maxWidth: 420 }}>
        <div style={{ fontSize: 64, fontWeight: 700, color: '#9aa4af', lineHeight: 1 }}>404</div>
        <b className="block text-lg mt-3 mb-1" style={{ color: '#1f2933' }}>Invalid link</b>
        <p className="text-sm" style={{ color: '#6b7785' }}>This link is wrong or no longer exists.</p>
      </div>
    </div>
  );
}
