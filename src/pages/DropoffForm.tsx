import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Package, Search, Trash2, TriangleAlert, XCircle } from 'lucide-react';
import BarcodeScanner from '@/components/BarcodeScanner';
import {
  checkDuplicates,
  getLocations,
  getSellers,
  playBeep,
  submitTransaction,
  type DuplicateInfo,
  type LocationOption,
} from '@/lib/api';
import { isBlank, isValidPhone, normalizeAwb, normalizePhone, type SellerForm } from '@/lib/validation';

type ScannedPackage = { awb: string; scannedAt: Date };

type SubmitSuccess = { reference: string; totalPackages: number };

export default function DropoffForm() {
  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [locationId, setLocationId] = useState<number | null>(null);
  const [mdpName, setMdpName] = useState('');

  const [seller, setSeller] = useState<SellerForm>({ seller_name: '', whatsapp_number: '', backup_phone: '', seller_address: '' });
  const [sellerQuery, setSellerQuery] = useState('');
  const [sellerResults, setSellerResults] = useState<SellerForm[]>([]);
  const [showSellerResults, setShowSellerResults] = useState(false);
  const [isNewSeller, setIsNewSeller] = useState(true);
  const [isEditingSeller, setIsEditingSeller] = useState(false);

  const [packages, setPackages] = useState<ScannedPackage[]>([]);
  const [manualAwb, setManualAwb] = useState('');
  const [lastScan, setLastScan] = useState<string | null>(null);

  const [duplicateWarning, setDuplicateWarning] = useState<DuplicateInfo | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<SubmitSuccess | null>(null);

  const selectedLocation = useMemo(() => locations.find((loc) => loc.location_id === locationId), [locations, locationId]);

  useEffect(() => {
    getLocations()
      .then((res) => setLocations(res.locations))
      .catch(() => setSubmitError('Tidak dapat memuat lokasi. Muat ulang halaman.'));
  }, []);

  useEffect(() => {
    if (isNewSeller || sellerQuery.trim().length < 2) {
      setSellerResults([]);
      return;
    }
    const handle = setTimeout(() => {
      getSellers(sellerQuery)
        .then((res) => {
          setSellerResults(res.sellers);
          setShowSellerResults(true);
        })
        .catch(() => setSellerResults([]));
    }, 300);
    return () => clearTimeout(handle);
  }, [sellerQuery, isNewSeller]);

  const validateForm = useCallback((): boolean => {
    const errors: Record<string, string> = {};
    if (!locationId) errors.location = 'Pilih lokasi dropoff terlebih dahulu.';
    if (selectedLocation?.location_type === 'MDP' && isBlank(mdpName)) errors.mdp_name = 'Isi nama MDP.';
    if (isBlank(seller.seller_name)) errors.seller_name = 'Isi nama seller atau toko.';
    if (!isValidPhone(seller.whatsapp_number)) errors.whatsapp_number = 'Nomor WhatsApp tidak valid (9-15 digit).';
    if (!isBlank(seller.backup_phone) && !isValidPhone(seller.backup_phone)) errors.backup_phone = 'Nomor cadangan tidak valid.';
    if (isBlank(seller.seller_address)) errors.seller_address = 'Isi alamat seller atau gudang.';
    if (packages.length === 0) errors.packages = 'Belum ada paket yang dipindai.';
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }, [locationId, selectedLocation, mdpName, seller, packages]);

  const handleScan = useCallback(
    (text: string) => {
      const awb = normalizeAwb(text);
      if (!awb) return;
      if (packages.some((p) => p.awb === awb)) {
        setDuplicateWarning(null);
        setFieldErrors((prev) => ({ ...prev, packages: 'Resi sudah ada dalam daftar.' }));
        setLastScan(awb);
        return;
      }
      setFieldErrors((prev) => ({ ...prev, packages: '' }));
      setLastScan(awb);
      setPackages((prev) => [...prev, { awb, scannedAt: new Date() }]);
      playBeep();

      checkDuplicates([awb])
        .then((res) => {
          if (res.duplicates.length > 0) setDuplicateWarning(res.duplicates[0]);
        })
        .catch(() => undefined);
    },
    [packages]
  );

  const addManualAwb = () => {
    const awb = normalizeAwb(manualAwb);
    if (!awb) return;
    handleScan(awb);
    setManualAwb('');
  };

  const removePackage = (awb: string) => {
    setPackages((prev) => prev.filter((p) => p.awb !== awb));
  };

  const pickSeller = (chosen: SellerForm) => {
    setSeller({ ...chosen, backup_phone: chosen.backup_phone ?? '' });
    setIsNewSeller(false);
    setIsEditingSeller(false);
    setShowSellerResults(false);
    setSellerQuery(chosen.seller_name);
  };

  const startNewSeller = () => {
    setSeller({ seller_name: '', whatsapp_number: '', backup_phone: '', seller_address: '' });
    setSellerQuery('');
    setIsNewSeller(true);
    setIsEditingSeller(false);
    setShowSellerResults(false);
  };

  const sellerFieldsDisabled = !isNewSeller && !isEditingSeller;

  const handleSubmit = async () => {
    setSubmitError(null);
    setDuplicateWarning(null);
    if (!validateForm()) {
      setSubmitError('Periksa kembali data yang diisi.');
      return;
    }
    setSubmitting(true);
    try {
      const awbNumbers = packages.map((p) => p.awb);
      const dupCheck = await checkDuplicates(awbNumbers);
      if (dupCheck.duplicates.length > 0) {
        setDuplicateWarning(dupCheck.duplicates[0]);
        setSubmitting(false);
        return;
      }
      const res = await submitTransaction({
        location_id: locationId!,
        mdp_name: selectedLocation?.location_type === 'MDP' ? mdpName.trim() : null,
        seller: {
          seller_id: isNewSeller ? undefined : seller.seller_id,
          seller_name: seller.seller_name.trim(),
          whatsapp_number: normalizePhone(seller.whatsapp_number),
          backup_phone: isBlank(seller.backup_phone) ? null : normalizePhone(seller.backup_phone),
          seller_address: seller.seller_address.trim(),
        },
        awb_numbers: awbNumbers,
      });
      setSuccess({ reference: res.transaction_reference, totalPackages: res.total_packages });
      setPackages([]);
      setSeller({ seller_name: '', whatsapp_number: '', backup_phone: '', seller_address: '' });
      setSellerQuery('');
      setIsNewSeller(true);
      setIsEditingSeller(false);
      setMdpName('');
      setLocationId(null);
      setFieldErrors({});
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Terjadi kesalahan. Coba lagi.';
      setSubmitError(message);
    } finally {
      setSubmitting(false);
    }
  };

  if (success) {
    return (
      <div className="min-h-screen bg-gray-100 px-4 py-10">
        <div className="mx-auto max-w-md rounded-2xl bg-white p-6 shadow">
          <div className="mb-4 flex items-center gap-3">
            <CheckCircle2 className="h-10 w-10 text-green-600" />
            <h1 className="text-xl font-bold text-navy-900">Pendataan Berhasil Dikirim</h1>
          </div>
          <p className="mb-2 text-sm text-gray-600">Nomor referensi transaksi:</p>
          <p className="mb-4 rounded-lg bg-navy-50 px-4 py-3 font-mono text-lg font-bold text-navy-900">{success.reference}</p>
          <p className="mb-6 text-sm text-gray-700">
            Jumlah paket terkirim: <span className="font-bold">{success.totalPackages}</span>
          </p>
          <button
            type="button"
            onClick={() => setSuccess(null)}
            className="w-full rounded-lg bg-navy-700 px-4 py-3 font-semibold text-white hover:bg-navy-800"
          >
            Pendataan Berikutnya
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 pb-24">
      <header className="bg-navy-800 px-4 py-4">
        <div className="mx-auto max-w-md">
          <h1 className="text-lg font-bold text-white">BI KAY — Pendataan Dropoff</h1>
          <p className="text-xs text-navy-200">DC Senen &amp; MDP</p>
        </div>
      </header>

      <main className="mx-auto max-w-md space-y-4 px-4 py-4">
        {submitError && (
          <div className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{submitError}</span>
          </div>
        )}

        {duplicateWarning && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">Resi sudah pernah terdaftar: {duplicateWarning.awb}</p>
              <p className="text-xs">
                Lokasi: {duplicateWarning.location_name} — Seller: {duplicateWarning.seller_name} — {duplicateWarning.scanned_at}
              </p>
              <button type="button" onClick={() => setDuplicateWarning(null)} className="mt-1 text-xs font-semibold underline">
                Tutup peringatan
              </button>
            </div>
          </div>
        )}

        {/* Lokasi Dropoff */}
        <section className="rounded-xl bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-navy-800">1. Lokasi Dropoff</h2>
          <div className="grid grid-cols-2 gap-2">
            {locations.map((loc) => (
              <button
                key={loc.location_id}
                type="button"
                onClick={() => {
                  setLocationId(loc.location_id);
                  if (loc.location_type === 'MDP' && loc.mdp_name) setMdpName(loc.mdp_name);
                }}
                className={`rounded-lg border-2 px-3 py-3 text-sm font-semibold transition-colors ${
                  locationId === loc.location_id
                    ? 'border-navy-700 bg-navy-700 text-white'
                    : 'border-gray-300 bg-white text-gray-700 hover:border-navy-400'
                }`}
              >
                {loc.mdp_name ?? loc.location_name}
              </button>
            ))}
          </div>
          {fieldErrors.location && <p className="mt-2 text-xs text-red-600">{fieldErrors.location}</p>}
          {selectedLocation?.location_type === 'MDP' && (
            <div className="mt-3">
              <label htmlFor="mdp-name" className="mb-1 block text-sm font-medium text-gray-700">
                Nama MDP <span className="text-red-600">*</span>
              </label>
              <input
                id="mdp-name"
                type="text"
                value={mdpName}
                onChange={(e) => setMdpName(e.target.value)}
                placeholder="Contoh: MDP Cempaka Putih"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-navy-500 focus:outline-none focus:ring-1 focus:ring-navy-500"
              />
              <p className="mt-1 text-xs text-gray-500">Gunakan nama MDP yang valid, contoh: MDP Cempaka Putih.</p>
              {fieldErrors.mdp_name && <p className="mt-1 text-xs text-red-600">{fieldErrors.mdp_name}</p>}
            </div>
          )}
        </section>

        {/* Data Seller */}
        <section className="rounded-xl bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-navy-800">2. Data Seller</h2>
            <div className="flex gap-2">
              {!isNewSeller && !isEditingSeller && (
                <button type="button" onClick={() => setIsEditingSeller(true)} className="text-xs font-semibold text-navy-700 underline">
                  Edit Data
                </button>
              )}
              {!isNewSeller && (
                <button type="button" onClick={startNewSeller} className="text-xs font-semibold text-navy-700 underline">
                  Isi Seller Baru
                </button>
              )}
            </div>
          </div>

          {sellerFieldsDisabled && (
            <p className="mb-3 rounded-lg bg-navy-50 px-3 py-2 text-xs text-navy-700">
              Menggunakan data seller terdaftar: <strong>{seller.seller_name}</strong>. Tekan "Edit Data" bila perlu diubah.
            </p>
          )}

          <div className="mb-3">
            <label htmlFor="seller-search" className="mb-1 block text-sm font-medium text-gray-700">
              Cari seller terdaftar (opsional)
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                id="seller-search"
                type="text"
                value={sellerQuery}
                onChange={(e) => {
                  setSellerQuery(e.target.value);
                  if (isNewSeller && e.target.value.trim().length >= 2) setIsNewSeller(false);
                }}
                placeholder="Nama toko / nomor telepon"
                className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm focus:border-navy-500 focus:outline-none focus:ring-1 focus:ring-navy-500"
              />
            </div>
            {showSellerResults && sellerResults.length > 0 && (
              <ul className="mt-1 divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">
                {sellerResults.map((result) => (
                  <li key={result.seller_id}>
                    <button
                      type="button"
                      onClick={() => pickSeller(result)}
                      className="w-full px-3 py-2 text-left hover:bg-navy-50"
                    >
                      <p className="text-sm font-medium text-gray-900">{result.seller_name}</p>
                      <p className="text-xs text-gray-500">{result.whatsapp_number}</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="seller-name" className="mb-1 block text-sm font-medium text-gray-700">
                Nama Seller / Toko <span className="text-red-600">*</span>
              </label>
              <input
                id="seller-name"
                type="text"
                disabled={sellerFieldsDisabled}
                value={seller.seller_name}
                onChange={(e) => setSeller((prev) => ({ ...prev, seller_name: e.target.value }))}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-navy-500 focus:outline-none focus:ring-1 focus:ring-navy-500 disabled:bg-gray-100"
              />
              {fieldErrors.seller_name && <p className="mt-1 text-xs text-red-600">{fieldErrors.seller_name}</p>}
            </div>
            <div>
              <label htmlFor="seller-wa" className="mb-1 block text-sm font-medium text-gray-700">
                Nomor WhatsApp <span className="text-red-600">*</span>
              </label>
              <input
                id="seller-wa"
                type="tel"
                inputMode="tel"
                disabled={sellerFieldsDisabled}
                value={seller.whatsapp_number}
                onChange={(e) => setSeller((prev) => ({ ...prev, whatsapp_number: e.target.value }))}
                placeholder="08xxxxxxxxxx"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-navy-500 focus:outline-none focus:ring-1 focus:ring-navy-500 disabled:bg-gray-100"
              />
              {fieldErrors.whatsapp_number && <p className="mt-1 text-xs text-red-600">{fieldErrors.whatsapp_number}</p>}
            </div>
            <div>
              <label htmlFor="seller-backup" className="mb-1 block text-sm font-medium text-gray-700">
                Nomor Telepon Cadangan
              </label>
              <input
                id="seller-backup"
                type="tel"
                inputMode="tel"
                disabled={sellerFieldsDisabled}
                value={seller.backup_phone}
                onChange={(e) => setSeller((prev) => ({ ...prev, backup_phone: e.target.value }))}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-navy-500 focus:outline-none focus:ring-1 focus:ring-navy-500 disabled:bg-gray-100"
              />
              {fieldErrors.backup_phone && <p className="mt-1 text-xs text-red-600">{fieldErrors.backup_phone}</p>}
            </div>
            <div>
              <label htmlFor="seller-address" className="mb-1 block text-sm font-medium text-gray-700">
                Alamat Seller / Gudang <span className="text-red-600">*</span>
              </label>
              <textarea
                id="seller-address"
                rows={2}
                disabled={sellerFieldsDisabled}
                value={seller.seller_address}
                onChange={(e) => setSeller((prev) => ({ ...prev, seller_address: e.target.value }))}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-navy-500 focus:outline-none focus:ring-1 focus:ring-navy-500 disabled:bg-gray-100"
              />
              {fieldErrors.seller_address && <p className="mt-1 text-xs text-red-600">{fieldErrors.seller_address}</p>}
            </div>
          </div>
        </section>

        {/* Scan Paket */}
        <section className="rounded-xl bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-navy-800">3. Scan Paket</h2>
          <BarcodeScanner onDetected={handleScan} />

          <div className="mt-3">
            <label htmlFor="manual-awb" className="mb-1 block text-sm font-medium text-gray-700">
              Input Manual (resi rusak / tidak terbaca)
            </label>
            <div className="flex gap-2">
              <input
                id="manual-awb"
                type="text"
                value={manualAwb}
                onChange={(e) => setManualAwb(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addManualAwb();
                  }
                }}
                placeholder="Tulis nomor resi"
                className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-navy-500 focus:outline-none focus:ring-1 focus:ring-navy-500"
              />
              <button
                type="button"
                onClick={addManualAwb}
                className="rounded-lg bg-navy-700 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-800"
              >
                Tambah
              </button>
            </div>
          </div>

          {lastScan && (
            <p className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-800">
              Terakhir dipindai: {lastScan}
            </p>
          )}
          {fieldErrors.packages && <p className="mt-2 text-xs text-red-600">{fieldErrors.packages}</p>}
        </section>

        {/* Daftar Paket */}
        <section className="rounded-xl bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-navy-800">4. Daftar Paket</h2>
            <span className="rounded-full bg-navy-100 px-3 py-1 text-sm font-bold text-navy-800">{packages.length} paket</span>
          </div>
          {packages.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-6 text-center text-sm text-gray-400">
              <Package className="h-8 w-8" />
              <span>Belum ada paket yang dipindai</span>
            </div>
          ) : (
            <ul className="divide-y divide-gray-100">
              {packages.map((pkg, index) => (
                <li key={pkg.awb} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-sm font-semibold text-gray-900">
                      {index + 1}. {pkg.awb}
                    </p>
                    <p className="text-xs text-gray-500">
                      {pkg.scannedAt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removePackage(pkg.awb)}
                    aria-label={`Hapus resi ${pkg.awb}`}
                    className="shrink-0 rounded-lg p-2 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <button
          type="button"
          onClick={handleSubmit}
          disabled={submitting}
          className="sticky bottom-4 w-full rounded-xl bg-navy-700 px-6 py-5 text-lg font-extrabold uppercase tracking-wide text-white shadow-lg transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:bg-gray-400"
        >
          {submitting ? 'Mengirim...' : 'Kirim Data'}
        </button>
      </main>
    </div>
  );
}
