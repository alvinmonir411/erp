'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  History,
  Search,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  Calendar,
  User as UserIcon,
  Store,
  Loader2,
  DollarSign,
  RotateCcw,
  Edit2
} from 'lucide-react';
import { getCollections } from '@/lib/api/dues';
import { formatCurrency, formatDate } from '@/lib/utils/format';
import { useAuth } from '../auth/auth-provider';
import { Role } from '@/types/api';
import Link from 'next/link';
import { EditCollectionModal } from './edit-collection-modal';
import { RevertCollectionModal } from './revert-collection-modal';

export function CollectionsPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  
  // Modals for edit & recovery
  const [editTarget, setEditTarget] = useState<any | null>(null);
  const [revertTarget, setRevertTarget] = useState<any | null>(null);

  const { data: collections = [], isLoading } = useQuery({
    queryKey: ['due-collections'],
    queryFn: getCollections,
  });

  const filteredCollections = collections.filter((c: any) =>
    c.shop?.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    c.srName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    c.orderId?.toString().includes(searchTerm)
  );

  const isSuperAdmin =
    user?.role === Role.SUPER_SUPER_ADMIN ||
    user?.role === Role.SUPER_ADMIN ||
    user?.role === Role.ADMIN;

  const handleRefresh = () => {
    queryClient.invalidateQueries({ queryKey: ['due-collections'] });
    queryClient.invalidateQueries({ queryKey: ['dues'] });
    queryClient.invalidateQueries({ queryKey: ['due-stats'] });
    queryClient.invalidateQueries({ queryKey: ['pending-approvals'] });
    queryClient.invalidateQueries({ queryKey: ['all-approvals-history'] });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'APPROVED':
        return { label: 'Approved', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
      case 'REJECTED':
        return { label: 'Rejected', cls: 'bg-rose-50 text-rose-700 border-rose-200' };
      case 'PENDING':
        return { label: 'Pending Approval', cls: 'bg-amber-50 text-amber-700 border-amber-200' };
      default:
        return { label: status, cls: 'bg-slate-50 text-slate-700 border-slate-200' };
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between no-print">
        <div>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900">Due & Collection History</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Shop due ledgers, cash collections, and payment history</p>
        </div>
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1 -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap">
          <Link
            href="/dues"
            className="inline-flex items-center gap-1.5 sm:gap-2 rounded-xl bg-white border border-slate-200 px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs shrink-0 whitespace-nowrap"
          >
            <DollarSign className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-indigo-600" />
            <span>Customer AR</span>
          </Link>
          <Link
            href="/dues/collections"
            className="inline-flex items-center gap-1.5 sm:gap-2 rounded-xl bg-indigo-600 px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-black text-white shadow-md shadow-indigo-500/20 shrink-0 whitespace-nowrap"
          >
            <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>Collection History</span>
          </Link>
          {(user?.role === Role.SUPER_SUPER_ADMIN || user?.role === Role.SUPER_ADMIN) && (
            <Link
              href="/dues/approvals"
              className="inline-flex items-center gap-1.5 sm:gap-2 rounded-xl bg-white border border-slate-200 px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs shrink-0 whitespace-nowrap"
            >
              <CheckCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-500" />
              <span>Payment Approvals</span>
            </Link>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden no-print">
        <div className="p-4 border-b border-slate-100 bg-slate-50/60">
          <div className="relative max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search history (shop, SR name or order #)..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-xs sm:text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 bg-white"
            />
          </div>
        </div>

        {/* Desktop View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-[11px] font-black uppercase tracking-wider text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3.5">Shop & Order</th>
                <th className="px-5 py-3.5">Collected By (SR)</th>
                <th className="px-5 py-3.5">Collected Amount</th>
                <th className="px-5 py-3.5">Date</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Notes / Reason</th>
                {isSuperAdmin && <th className="px-5 py-3.5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={isSuperAdmin ? 7 : 6} className="px-6 py-12 text-center">
                    <Loader2 className="w-7 h-7 animate-spin text-indigo-600 mx-auto" />
                    <p className="mt-2 text-xs text-slate-400 font-bold">Loading collections...</p>
                  </td>
                </tr>
              ) : filteredCollections.length === 0 ? (
                <tr>
                  <td colSpan={isSuperAdmin ? 7 : 6} className="px-6 py-12 text-center text-slate-400 text-sm font-bold">
                    No collection records found.
                  </td>
                </tr>
              ) : (
                filteredCollections.map((c: any) => {
                  const badge = getStatusBadge(c.status);
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-3.5">
                        <div>
                          <p className="font-black text-slate-900 text-sm">{c.shop?.name || 'Direct Sale'}</p>
                          <p className="text-[10px] font-black text-indigo-600 tracking-tight">Order #{c.orderId}</p>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <UserIcon className="w-3.5 h-3.5 text-slate-400" />
                          <span className="font-bold text-slate-800 text-xs">{c.srName}</span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 font-black text-emerald-600 text-sm">{formatCurrency(c.collectedAmount)}</td>
                      <td className="px-5 py-3.5 text-slate-600 text-xs font-semibold">
                        {formatDate(c.collectionDate)}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black border ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600 max-w-xs truncate" title={c.note || c.rejectedReason}>
                        {c.note || '-'}
                        {c.rejectedReason && (
                          <p className="text-rose-500 font-bold mt-0.5">Rejected Reason: {c.rejectedReason}</p>
                        )}
                      </td>
                      {isSuperAdmin && (
                        <td className="px-5 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditTarget(c)}
                              className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-1 text-xs font-bold hover:bg-indigo-100 transition-colors"
                              title="Edit Collection"
                            >
                              <Edit2 className="w-3 h-3" />
                              Edit
                            </button>
                            {c.status === 'APPROVED' && (
                              <button
                                type="button"
                                onClick={() => setRevertTarget(c)}
                                className="inline-flex items-center gap-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 px-2.5 py-1 text-xs font-black hover:bg-rose-100 transition-colors"
                                title="Revert Approval & Recover"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Revert
                              </button>
                            )}
                            {c.status === 'REJECTED' && (
                              <button
                                type="button"
                                onClick={() => setRevertTarget(c)}
                                className="inline-flex items-center gap-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 px-2.5 py-1 text-xs font-bold hover:bg-amber-100 transition-colors"
                                title="Re-open / Recover Request"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Re-open
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile View */}
        <div className="md:hidden flex flex-col divide-y divide-slate-100">
          {isLoading ? (
            <div className="p-12 text-center">
              <Loader2 className="w-7 h-7 animate-spin text-indigo-600 mx-auto" />
              <p className="mt-2 text-xs text-slate-400 font-bold">Loading collections...</p>
            </div>
          ) : filteredCollections.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs font-bold">
              No collection records found.
            </div>
          ) : (
            filteredCollections.map((c: any) => {
              const badge = getStatusBadge(c.status);
              return (
                <div key={c.id} className="p-4 flex flex-col gap-3">
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="font-black text-slate-900 text-sm">{c.shop?.name || 'Direct Sale'}</p>
                      <p className="text-[10px] font-bold text-slate-400 mt-0.5">Order #{c.orderId} • SR: {c.srName}</p>
                    </div>
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-black border ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>
                  
                  <div className="flex justify-between items-center bg-slate-50 p-3 rounded-xl border border-slate-100 mt-1">
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase">Collected Amount</p>
                      <p className="font-black text-emerald-600 text-base">{formatCurrency(c.collectedAmount)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-bold text-slate-400 uppercase">Date</p>
                      <p className="font-bold text-slate-700 text-xs">{formatDate(c.collectionDate)}</p>
                    </div>
                  </div>

                  {(c.note || c.rejectedReason) && (
                    <div className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                      {c.note && <p><span className="font-bold text-slate-700">Note:</span> {c.note}</p>}
                      {c.rejectedReason && <p className="text-rose-500 font-bold mt-0.5">Rejected Reason: {c.rejectedReason}</p>}
                    </div>
                  )}

                  {isSuperAdmin && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditTarget(c)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-50 border border-indigo-200 px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      {c.status === 'APPROVED' && (
                        <button
                          type="button"
                          onClick={() => setRevertTarget(c)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-black text-rose-700 hover:bg-rose-100"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Revert / Recover
                        </button>
                      )}
                      {c.status === 'REJECTED' && (
                        <button
                          type="button"
                          onClick={() => setRevertTarget(c)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-bold text-amber-700 hover:bg-amber-100"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Re-open
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Edit Collection Modal */}
      {editTarget && (
        <EditCollectionModal
          collection={editTarget}
          onClose={() => setEditTarget(null)}
          onSuccess={handleRefresh}
        />
      )}

      {/* Revert / Recover Modal */}
      {revertTarget && (
        <RevertCollectionModal
          collection={revertTarget}
          onClose={() => setRevertTarget(null)}
          onSuccess={handleRefresh}
        />
      )}
    </div>
  );
}
