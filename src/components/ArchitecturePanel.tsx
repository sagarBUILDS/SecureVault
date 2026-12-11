export function ArchitecturePanel() {
  return (
    <section id="architecture" className="rounded-xl border border-slate-800 bg-[#0D1526] p-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-white">
          Cryptographic Profile &amp; Visible Metadata
        </h2>
        <p className="mt-1 text-sm text-slate-400">
          Transparent breakdown of what remains strictly in browser memory versus what the backend stores in SQLite.
        </p>
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-2">
        <div className="space-y-2.5 border-t border-slate-800 pt-4">
          <h3 className="text-sm font-semibold text-emerald-400">
            Browser-Only (Never Sent to Server)
          </h3>
          <ul className="space-y-1.5 text-sm text-slate-300">
            <li>Master password (cleared immediately after PBKDF2 derivation)</li>
            <li>256-bit AES-GCM CryptoKey (non-extractable via Web Crypto API)</li>
            <li>Plaintext file bytes before encryption and after decryption</li>
            <li>Mode B key reference is discarded on Lock Vault or 10-minute inactivity</li>
          </ul>
        </div>

        <div className="space-y-2.5 border-t border-slate-800 pt-4">
          <h3 className="text-sm font-semibold text-slate-200">
            Visible Metadata Stored in SQLite
          </h3>
          <ul className="space-y-1.5 text-sm text-slate-300">
            <li>Vault name, random 16-byte salt, verifier IV &amp; encrypted verifier tag, 600,000 iterations</li>
            <li>UUID file identifier, original filename, MIME type, plaintext &amp; ciphertext byte sizes</li>
            <li>Random 12-byte IV per file, encryption mode label (Mode A / Mode B), upload timestamp</li>
            <li>Raw AES-256-GCM ciphertext + 128-bit auth tag stored as &lt;uuid&gt;.enc on disk</li>
          </ul>
        </div>
      </div>

      <p className="mt-5 border-t border-slate-800/80 pt-4 text-xs text-slate-400 leading-relaxed">
        Security boundary notice: SecureVault is an educational zero-knowledge MVP built on standard
        browser Web Crypto APIs (AES-256-GCM and PBKDF2-SHA256). It has not undergone a third-party
        security audit and does not encrypt file names or file sizes in SQLite metadata.
      </p>
    </section>
  );
}
