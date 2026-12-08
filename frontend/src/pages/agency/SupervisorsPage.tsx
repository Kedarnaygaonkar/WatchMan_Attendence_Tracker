import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import toast from 'react-hot-toast';
import {
  Plus, Search, Edit2, ShieldCheck, X, Trash2, Copy, ExternalLink,
  QrCode, RefreshCw, UserCheck, UserX, RotateCcw, Check
} from 'lucide-react';
import api from '../../api/client';
import { useAuthStore } from '../../stores/authStore';

interface Supervisor {
  id: string;
  employee_id: string;
  full_name: string;
  phone: string;
  email: string;
  status: 'active' | 'inactive' | 'suspended';
  face_registered: boolean;
  notes?: string;
  agency_id: string;
  agency_name?: string;
  total_visits?: number;
}

interface AgencyUrlInfo {
  agency_id: string;
  agency_name: string;
  supervisor_token: string;
}

const FRONTEND_URL = window.location.origin;

const defaultForm = {
  employeeId: '',
  fullName: '',
  phone: '',
  email: '',
  status: 'active' as 'active' | 'inactive' | 'suspended',
  notes: '',
  agencyId: '',
};

export default function SupervisorsPage() {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const isSuperAdmin = user?.role === 'super_admin';

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [agencyFilter, setAgencyFilter] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editSup, setEditSup] = useState<Supervisor | null>(null);
  const [form, setForm] = useState(defaultForm);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // QR Modal state
  const [qrModalInfo, setQrModalInfo] = useState<{ agencyName: string; url: string; qrDataUrl: string } | null>(null);

  const { data: agencies = [] } = useQuery({
    queryKey: ['agencies'],
    queryFn: async () => {
      const { data } = await api.get('/agencies');
      return data.data;
    },
    enabled: isSuperAdmin,
  });

  const { data: agencyUrlData } = useQuery({
    queryKey: ['supervisor-agency-url', agencyFilter],
    queryFn: async () => {
      const params: any = {};
      if (isSuperAdmin && agencyFilter) params.agency_id = agencyFilter;
      const { data } = await api.get('/supervisors/agency-url', { params });
      return data.data as AgencyUrlInfo | AgencyUrlInfo[];
    },
  });

  const agencyUrlList: AgencyUrlInfo[] = Array.isArray(agencyUrlData)
    ? agencyUrlData
    : agencyUrlData
    ? [agencyUrlData]
    : [];

  const { data: supervisors = [], isLoading } = useQuery({
    queryKey: ['supervisors', search, statusFilter, agencyFilter],
    queryFn: async () => {
      const params: any = {
        search: search || undefined,
        status: statusFilter || undefined,
      };
      if (isSuperAdmin && agencyFilter) params.agency_id = agencyFilter;
      const { data } = await api.get('/supervisors', { params });
      return data.data as Supervisor[];
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (payload: typeof form) => {
      if (editSup) return api.put(`/supervisors/${editSup.id}`, payload);
      return api.post('/supervisors', payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['supervisors'] });
      toast.success(editSup ? 'Supervisor updated!' : 'Supervisor added!');
      closeModal();
    },
    onError: (e: any) => toast.error(e.response?.data?.message || 'Failed to save supervisor'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/supervisors/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['supervisors'] });
      toast.success('Supervisor removed');
    },
    onError: (e: any) => toast.error(e.response?.data?.message || 'Failed to remove supervisor'),
  });

  const resetFaceMutation = useMutation({
    mutationFn: (id: string) => api.post(`/supervisors/${id}/reset-face`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['supervisors'] });
      toast.success('Face registration reset');
    },
    onError: (e: any) => toast.error(e.response?.data?.message || 'Failed to reset face'),
  });

  const regenerateUrlMutation = useMutation({
    mutationFn: (agencyId: string) => api.post('/supervisors/regenerate-url', { agencyId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['supervisor-agency-url'] });
      toast.success('Supervisor URL regenerated!');
    },
    onError: (e: any) => toast.error(e.response?.data?.message || 'Failed to regenerate URL'),
  });

  function openAddModal() {
    setEditSup(null);
    setForm({ ...defaultForm, agencyId: agencyFilter || '' });
    setShowModal(true);
  }

  function openEditModal(sup: Supervisor) {
    setEditSup(sup);
    setForm({
      employeeId: sup.employee_id,
      fullName: sup.full_name,
      phone: sup.phone || '',
      email: sup.email || '',
      status: sup.status,
      notes: sup.notes || '',
      agencyId: sup.agency_id || '',
    });
    setShowModal(true);
  }

  function closeModal() {
    setShowModal(false);
    setEditSup(null);
    setForm(defaultForm);
  }

  function handleCopyUrl(url: string, key: string) {
    navigator.clipboard.writeText(url);
    setCopiedId(key);
    toast.success('Supervisor Check-In URL copied!');
    setTimeout(() => setCopiedId(null), 2000);
  }

  async function handleShowQr(agencyName: string, url: string) {
    try {
      const qrDataUrl = await QRCode.toDataURL(url, {
        width: 480,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' },
      });
      setQrModalInfo({ agencyName, url, qrDataUrl });
    } catch {
      toast.error('Failed to generate QR code');
    }
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="section-title flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-brand-400" />
            Supervisors
          </h1>
          <p className="text-slate-400 text-sm">
            Manage field supervisors and share your agency&apos;s supervisor check-in URL
          </p>
        </div>
        <button
          onClick={openAddModal}
          className="btn-primary flex items-center gap-2 px-4 py-2.5 text-sm"
        >
          <Plus className="w-4 h-4" /> Add Supervisor
        </button>
      </div>

      {/* Agency Supervisor Check-In URL Card(s) */}
      {agencyUrlList.length > 0 && (
        <div className="card p-5 border border-brand-500/30 bg-gradient-to-br from-brand-500/10 via-surface-800 to-surface-800">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <ExternalLink className="w-4 h-4 text-brand-400" />
                Agency Supervisor Check-In URL
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Supervisors open this URL on their phone, select the society they are visiting, and scan their face to mark their entry.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {agencyUrlList.map((info) => {
              const url = `${FRONTEND_URL}/supervisor-scan/${info.supervisor_token}`;
              const isCopied = copiedId === info.agency_id;
              return (
                <div
                  key={info.agency_id}
                  className="flex flex-wrap items-center justify-between gap-3 bg-surface-900/90 border border-surface-700 rounded-xl p-3"
                >
                  <div className="min-w-0 flex-1">
                    {isSuperAdmin && (
                      <p className="text-[11px] font-bold uppercase tracking-wider text-brand-400 mb-0.5">
                        {info.agency_name}
                      </p>
                    )}
                    <p className="font-mono text-xs sm:text-sm text-slate-200 truncate">{url}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleCopyUrl(url, info.agency_id)}
                      className="btn-outline px-3 py-1.5 text-xs rounded-lg flex items-center gap-1.5"
                    >
                      {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {isCopied ? 'Copied' : 'Copy URL'}
                    </button>
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-primary px-3 py-1.5 text-xs rounded-lg flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Open
                    </a>
                    <button
                      onClick={() => handleShowQr(info.agency_name, url)}
                      className="btn-outline px-2.5 py-1.5 text-xs rounded-lg flex items-center gap-1"
                      title="Show QR Code"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => {
                        if (window.confirm(`Regenerate supervisor URL for ${info.agency_name}? Old link will stop working.`)) {
                          regenerateUrlMutation.mutate(info.agency_id);
                        }
                      }}
                      className="btn-outline px-2.5 py-1.5 text-xs rounded-lg text-amber-400 border-amber-500/30 hover:bg-amber-500/10"
                      title="Regenerate URL"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="card p-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by supervisor name, ID, or phone..."
            className="input pl-9 w-full"
          />
        </div>
        {isSuperAdmin && (
          <select
            value={agencyFilter}
            onChange={(e) => setAgencyFilter(e.target.value)}
            className="input w-52"
          >
            <option value="">All Agencies</option>
            {agencies.map((a: any) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        )}
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input w-40"
        >
          <option value="">All Status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>

      {/* Supervisors Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-surface-900/70 text-slate-400 text-xs uppercase font-bold border-b border-surface-700">
              <tr>
                <th className="px-4 py-3">Supervisor ID</th>
                <th className="px-4 py-3">Full Name</th>
                {isSuperAdmin && <th className="px-4 py-3">Agency</th>}
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Face Setup</th>
                <th className="px-4 py-3 text-center">Total Visits</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-800">
              {isLoading ? (
                <tr>
                  <td colSpan={isSuperAdmin ? 8 : 7} className="px-4 py-10 text-center text-slate-400">
                    Loading supervisors...
                  </td>
                </tr>
              ) : supervisors.length === 0 ? (
                <tr>
                  <td colSpan={isSuperAdmin ? 8 : 7} className="px-4 py-12 text-center text-slate-400">
                    <ShieldCheck className="w-10 h-10 mx-auto mb-2 opacity-30" />
                    <p className="font-semibold text-slate-300">No supervisors found</p>
                    <p className="text-xs mt-1">Click &quot;Add Supervisor&quot; to register a field supervisor.</p>
                  </td>
                </tr>
              ) : (
                supervisors.map((sup) => (
                  <tr key={sup.id} className="hover:bg-surface-800/40 transition-colors">
                    <td className="px-4 py-3">
                      <span className="font-mono font-bold text-xs px-2.5 py-1 rounded-md bg-brand-500/15 text-brand-300 border border-brand-500/30">
                        {sup.employee_id}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-100">
                      {sup.full_name}
                      {sup.email && <p className="text-xs text-slate-400 font-normal">{sup.email}</p>}
                    </td>
                    {isSuperAdmin && (
                      <td className="px-4 py-3 text-slate-300 text-xs">{sup.agency_name || '—'}</td>
                    )}
                    <td className="px-4 py-3 text-slate-300 font-mono text-xs">{sup.phone || '—'}</td>
                    <td className="px-4 py-3">
                      {sup.face_registered ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          <UserCheck className="w-3 h-3" /> Registered
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          <UserX className="w-3 h-3" /> Pending First Scan
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="font-mono font-bold text-slate-200">{sup.total_visits ?? 0}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-bold uppercase ${
                        sup.status === 'active'
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                      }`}>
                        {sup.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {sup.face_registered && (
                          <button
                            onClick={() => {
                              if (window.confirm(`Reset registered face for ${sup.full_name}?`)) {
                                resetFaceMutation.mutate(sup.id);
                              }
                            }}
                            className="p-1.5 rounded-lg text-amber-400 hover:bg-amber-500/15 transition-colors"
                            title="Reset Face Registration"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          onClick={() => openEditModal(sup)}
                          className="p-1.5 rounded-lg text-slate-300 hover:bg-surface-700 transition-colors"
                          title="Edit Supervisor"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => {
                            if (window.confirm(`Delete supervisor ${sup.full_name} and all their visit history?`)) {
                              deleteMutation.mutate(sup.id);
                            }
                          }}
                          className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 transition-colors"
                          title="Delete Supervisor"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Supervisor Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-surface-900 border border-surface-700 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-100">
                {editSup ? 'Edit Supervisor' : 'Add New Supervisor'}
              </h3>
              <button onClick={closeModal} className="text-slate-400 hover:text-slate-200">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (isSuperAdmin && !editSup && !form.agencyId) {
                  toast.error('Please select an agency');
                  return;
                }
                saveMutation.mutate(form);
              }}
              className="space-y-4"
            >
              {isSuperAdmin && !editSup && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Agency *</label>
                  <select
                    value={form.agencyId}
                    onChange={(e) => setForm({ ...form, agencyId: e.target.value })}
                    className="input w-full"
                    required
                  >
                    <option value="">Select Agency...</option>
                    {agencies.map((a: any) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Supervisor ID *</label>
                  <input
                    type="text"
                    value={form.employeeId}
                    onChange={(e) => setForm({ ...form, employeeId: e.target.value.toUpperCase() })}
                    placeholder="e.g. SUP-001"
                    className="input w-full font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as any })}
                    className="input w-full"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Full Name *</label>
                <input
                  type="text"
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  placeholder="Enter supervisor full name"
                  className="input w-full"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Phone</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="98XXXXXXXX"
                    className="input w-full"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="Optional"
                    className="input w-full"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Notes</label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Zone / route notes (optional)"
                  className="input w-full"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={closeModal} className="btn-outline px-4 py-2 text-sm">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveMutation.isPending}
                  className="btn-primary px-5 py-2 text-sm"
                >
                  {saveMutation.isPending ? 'Saving...' : editSup ? 'Update' : 'Create Supervisor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QR Code Modal */}
      {qrModalInfo && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white text-[#0f172a] rounded-2xl max-w-sm w-full p-6 text-center shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-base text-[#0f172a]">Supervisor Check-In QR</h3>
              <button onClick={() => setQrModalInfo(null)} className="text-[#475569] hover:text-[#0f172a]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs font-bold text-[#1a3db5] mb-3">{qrModalInfo.agencyName}</p>
            <img src={qrModalInfo.qrDataUrl} alt="Supervisor Check-In QR" className="w-56 h-56 mx-auto border border-[#cbd5e1] rounded-xl p-2" />
            <p className="text-[11px] font-mono text-[#334155] mt-3 break-all bg-[#f1f5f9] p-2 rounded-lg border border-[#e2e8f0]">
              {qrModalInfo.url}
            </p>
            <button
              onClick={() => handleCopyUrl(qrModalInfo.url, 'modal')}
              className="mt-4 w-full py-2.5 bg-[#1a3db5] hover:bg-[#1530a0] text-white font-bold rounded-xl text-sm flex items-center justify-center gap-2"
            >
              <Copy className="w-4 h-4" /> Copy Check-In URL
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
