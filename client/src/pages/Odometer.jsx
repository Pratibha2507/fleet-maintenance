import { useState } from 'react';
import { Download, Upload, FileText } from 'lucide-react';
import { api } from '../api';
import { ErrorBox, primaryBtn, ghostBtn } from '../components/ui';

// Saves text as a CSV file on the person's computer.
// The leading \uFEFF lets Excel read the file as UTF-8.
function saveFile(name, text) {
  const blob = new Blob(['\uFEFF' + text.replace(/^\uFEFF/, '')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function Odometer() {
  const [file, setFile] = useState(null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);

  async function exportHistory() {
    setError('');
    setExporting(true);
    try {
      const text = await api('/api/exports/service-history');
      saveFile(`service-history-${new Date().toISOString().slice(0, 10)}.csv`, text);
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  }

  async function importFile(e) {
    e.preventDefault();
    if (!file) return;
    setError('');
    setReport(null);
    setImporting(true);
    try {
      const text = await file.text();
      const data = await api('/api/odometer/import', {
        method: 'POST',
        headers: { 'Content-Type': 'text/csv' },
        body: text,
      });
      setReport(data);
      // New readings can make vehicles due, which changes the alert count
      window.dispatchEvent(new Event('alerts-changed'));
    } catch (err) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  }

  const card = 'rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Odometer and CSV</h1>
        <p className="text-slate-500">Update many odometer readings at once, and export the service history.</p>
      </div>

      <ErrorBox message={error} />

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={importFile} className={card}>
          <h2 className="font-semibold text-slate-900">Bulk update odometer readings</h2>
          <p className="mt-1 text-sm text-slate-500">
            Upload a CSV file with two columns: <code className="rounded bg-slate-100 px-1">registration_no</code> and{' '}
            <code className="rounded bg-slate-100 px-1">reading_km</code>. Valid rows are applied even if other
            rows are rejected, and every row is reported below.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => setFile(e.target.files[0] || null)}
              className="text-sm file:mr-3 file:rounded-xl file:border-0 file:bg-slate-100 file:px-4 file:py-2 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-200"
            />
            <button type="submit" className={primaryBtn} disabled={!file || importing}>
              <Upload size={16} /> {importing ? 'Uploading…' : 'Upload and apply'}
            </button>
          </div>

          <button
            type="button"
            className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:underline"
            onClick={() => saveFile('odometer-template.csv', 'registration_no,reading_km\r\nDL01AB1001,48500\r\n')}
          >
            <FileText size={15} /> Download a template file
          </button>
        </form>

        <div className={card}>
          <h2 className="font-semibold text-slate-900">Export service history</h2>
          <p className="mt-1 text-sm text-slate-500">
            Every service record with its vehicle, technicians, dates and status, as a CSV file you can open in Excel.
          </p>
          <button className={`${ghostBtn} mt-4`} onClick={exportHistory} disabled={exporting}>
            <Download size={16} /> {exporting ? 'Preparing…' : 'Download CSV'}
          </button>
        </div>
      </div>

      {report && (
        <div className={card}>
          <h2 className="font-semibold text-slate-900">Import report</h2>
          <div className="mt-3 flex flex-wrap gap-3 text-sm">
            <span className="rounded-xl bg-slate-100 px-3 py-1.5 font-medium text-slate-700">
              {report.summary.total} rows
            </span>
            <span className="rounded-xl bg-emerald-100 px-3 py-1.5 font-medium text-emerald-800">
              {report.summary.updated} updated
            </span>
            <span className="rounded-xl bg-red-100 px-3 py-1.5 font-medium text-red-800">
              {report.summary.rejected} rejected
            </span>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4 font-medium">Line</th>
                  <th className="px-4 py-2 font-medium">Registration</th>
                  <th className="px-4 py-2 font-medium">Reading (km)</th>
                  <th className="px-4 py-2 font-medium">Result</th>
                  <th className="px-4 py-2 font-medium">Reason</th>
                </tr>
              </thead>
              <tbody>
                {report.rows.map((row) => (
                  <tr key={row.line} className="border-b border-slate-100 last:border-0">
                    <td className="py-2.5 pr-4 text-slate-500">{row.line}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{row.registration_no || '—'}</td>
                    <td className="px-4 py-2.5">{row.reading_km || '—'}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          row.result === 'updated' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {row.result === 'updated' ? 'Updated' : 'Rejected'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{row.reason || ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}