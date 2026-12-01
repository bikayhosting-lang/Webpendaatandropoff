import { useEffect, useMemo, useState } from 'react';
import { Download, LogOut, RefreshCw, Search } from 'lucide-react';
import ExcelJS from 'exceljs';
import { clearAdminToken, downloadBlob, getAdminToken } from '@/lib/auth';
import { getAdminPackages, type AdminPackageRow } from '@/lib/api';

type PackageRow = {
  package_id: number;
  transaction_reference: string;
  location_name: string;
  location_type: string;
  mdp_name: string | null;
  seller_name: string;
  whatsapp_number: string;
  backup_phone: string | null;
  seller_address: string;
  awb_number: string;
  scanned_at: string;
  submitted_at: string;
};

function formatDateTime(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  return {
    date: d.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' }),
    time: d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  };
}

export default function AdminPage() {
  const [rows, setRows] = useState<AdminPackageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const fetchRows = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = getAdminToken() ?? '';
      const data = await getAdminPackages(token, {
        q: search.trim() || undefined,
        location: locationFilter || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
      });
      setRows(data.rows ?? []);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal memuat data.';
      if (message.includes('login kembali')) {
        clearAdminToken();
        window.location.reload();
        return;
      }
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRows();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const exportCsv = () => {
    const header = ['No', 'Lokasi Dropoff', 'Nama Seller', 'Nomor WA', 'Nomor Cadangan', 'Alamat Seller', 'Nomor Resi', 'Tanggal Scan', 'Jam Scan', 'Tanggal Kirim', 'Nomor Transaksi'];
    const lines = rows.map((row, i) => {
      const scan = formatDateTime(row.scanned_at);
      const submitted = formatDateTime(row.submitted_at);
      const location = row.location_type === 'MDP' && row.mdp_name ? `${row.location_name} - ${row.mdp_name}` : row.location_name;
      const cells = [i + 1, location, row.seller_name, row.whatsapp_number, row.backup_phone ?? '', row.seller_address, row.awb_number, scan.date, scan.time, submitted.date, row.transaction_reference];
      return cells.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',');
    });
    downloadBlob(['\uFEFF', [header.join(','), ...lines].join('\r\n')].join(''), 'pendataan-paket.csv', 'text/csv;charset=utf-8;');
  };

  const exportExcel = () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Pendataan Paket');
    sheet.columns = [
      { header: 'No', key: 'no', width: 6 },
      { header: 'Lokasi Dropoff', key: 'lokasi', width: 22 },
      { header: 'Nama Seller', key: 'seller', width: 25 },
      { header: 'Nomor WA', key: 'wa', width: 18 },
      { header: 'Nomor Cadangan', key: 'cadangan', width: 18 },
      { header: 'Alamat Seller', key: 'alamat', width: 40 },
      { header: 'Nomor Resi', key: 'resi', width: 25 },
      { header: 'Tanggal Scan', key: 'tgl_scan', width: 14 },
      { header: 'Jam Scan', key: 'jam_scan', width: 12 },
      { header: 'Tanggal Kirim', key: 'tgl_kirim', width: 14 },
      { header: 'Nomor Transaksi', key: 'trx', width: 28 },
    ];
    rows.forEach((row, i) => {
      const scan = formatDateTime(row.scanned_at);
      const submitted = formatDateTime(row.submitted_at);
      sheet.addRow({
        no: i + 1,
        lokasi: row.location_type === 'MDP' && row.mdp_name ? `${row.location_name} - ${row.mdp_name}` : row.location_name,
        seller: row.seller_name,
        wa: row.whatsapp_number,
        cadangan: row.backup_phone ?? '',
        alamat: row.seller_address,
        resi: row.awb_number,
        tgl_scan: scan.date,
        jam_scan: scan.time,
        tgl_kirim: submitted.date,
        trx: row.transaction_reference,
      });
    });
    sheet.getRow(1).font = { bold: true };
    workbook.xlsx.writeBuffer().then((buffer) => {
      downloadBlob(buffer, 'pendataan-paket.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    });
  };

  const total = rows.length;
  const uniqueSellers = useMemo(() => new Set(rows.map((r) => r.seller_name)).size, [rows]);

  return (
    <div className="min-h-screen bg-gray-100">
      <header className="sticky top-0 z-10 bg-navy-800 px-4 py-3">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div>
            <h1 className="text-base font-bold text-white">Admin — Spreadsheet Pendataan</h1>
            <p className="text-xs text-navy-200">BI KAY Dropoff</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={fetchRows}
              aria-label="Muat ulang"
              className="rounded-lg p-2 text-navy-100 hover:bg-navy-700"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                clearAdminToken();
                window.location.reload();
              }}
              aria-label="Keluar"
              className="rounded-lg p-2 text-navy-100 hover:bg-navy-700"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 px-4 py-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-gray-500">Total Paket</p>
            <p className="text-2xl font-bold text-navy-900">{total}</p>
          </div>
          <div className="rounded-xl bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-gray-500">Seller Terlihat</p>
            <p className="text-2xl font-bold text-navy-900">{uniqueSellers}</p>
          </div>
        </div>

        <div className="rounded-xl bg-white p-4 shadow-sm">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative sm:col-span-2">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') fetchRows();
                }}
                placeholder="Cari resi, nama seller, nomor WA"
                className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm focus:border-navy-500 focus:outline-none focus:ring-1 focus:ring-navy-500"
              />
            </div>
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-navy-500 focus:outline-none focus:ring-1 focus:ring-navy-500"
            >
              <option value="">Semua Lokasi</option>
              <option value="DC_SENEN">DC Senen</option>
              <option value="MDP">MDP</option>
            </select>
            <div className="flex gap-2">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-2 py-2 text-sm"
                aria-label="Tanggal mulai"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-2 py-2 text-sm"
                aria-label="Tanggal akhir"
              />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={fetchRows}
              className="rounded-lg bg-navy-700 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-800"
            >
              Terapkan Filter
            </button>
            <button
              type="button"
              onClick={exportCsv}
              className="flex items-center gap-1.5 rounded-lg border border-navy-300 px-4 py-2 text-sm font-semibold text-navy-700 hover:bg-navy-50"
            >
              <Download className="h-4 w-4" /> CSV
            </button>
            <button
              type="button"
              onClick={exportExcel}
              className="flex items-center gap-1.5 rounded-lg border border-navy-300 px-4 py-2 text-sm font-semibold text-navy-700 hover:bg-navy-50"
            >
              <Download className="h-4 w-4" /> Excel
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div>
        )}

        <div className="overflow-x-auto rounded-xl bg-white shadow-sm">
          {loading ? (
            <p className="px-4 py-10 text-center text-sm text-gray-500">Memuat data...</p>
          ) : rows.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-gray-500">Tidak ada data</p>
          ) : (
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-navy-50 text-xs uppercase tracking-wide text-navy-700">
                <tr>
                  <th className="px-3 py-2">No</th>
                  <th className="px-3 py-2">Lokasi</th>
                  <th className="px-3 py-2">Nama Seller</th>
                  <th className="px-3 py-2">Nomor WA</th>
                  <th className="px-3 py-2">Nomor Cadangan</th>
                  <th className="px-3 py-2">Alamat Seller</th>
                  <th className="px-3 py-2">Nomor Resi</th>
                  <th className="px-3 py-2">Tanggal Scan</th>
                  <th className="px-3 py-2">Jam Scan</th>
                  <th className="px-3 py-2">Tanggal Kirim</th>
                  <th className="px-3 py-2">Nomor Transaksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((row, i) => {
                  const scan = formatDateTime(row.scanned_at);
                  const submitted = formatDateTime(row.submitted_at);
                  const location = row.location_type === 'MDP' && row.mdp_name ? `${row.location_name} — ${row.mdp_name}` : row.location_name;
                  return (
                    <tr key={row.package_id} className="hover:bg-navy-50/50">
                      <td className="px-3 py-2 text-gray-500">{i + 1}</td>
                      <td className="px-3 py-2 font-medium text-navy-900">{location}</td>
                      <td className="px-3 py-2">{row.seller_name}</td>
                      <td className="px-3 py-2">{row.whatsapp_number}</td>
                      <td className="px-3 py-2">{row.backup_phone ?? '—'}</td>
                      <td className="max-w-[200px] truncate px-3 py-2" title={row.seller_address}>{row.seller_address}</td>
                      <td className="px-3 py-2 font-mono font-semibold">{row.awb_number}</td>
                      <td className="px-3 py-2">{scan.date}</td>
                      <td className="px-3 py-2">{scan.time}</td>
                      <td className="px-3 py-2">{submitted.date}</td>
                      <td className="px-3 py-2 font-mono text-xs">{row.transaction_reference}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </main>
    </div>
  );
}
