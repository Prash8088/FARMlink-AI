import React, { useState, useEffect } from 'react';
import { blockchainService } from '../../services/blockchainService';
import { formatDateTime } from '../../utils/formatters';
import {
  ShieldCheck,
  ShieldAlert,
  Clock,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Layers,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Hash,
  Cpu,
  Info
} from 'lucide-react';

export const BlockchainAuditTrail = ({ orderId, orderNumber }) => {
  const [audits, setAudits] = useState([]);
  const [verification, setVerification] = useState(null);
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const [expandedSeq, setExpandedSeq] = useState(null);
  const [copiedHash, setCopiedHash] = useState(null);

  const fetchAuditData = async () => {
    try {
      setLoading(true);
      setError('');
      const [auditRes, verifyRes] = await Promise.allSettled([
        blockchainService.getOrderAuditTrail(orderId),
        blockchainService.verifyOrder(orderId)
      ]);

      if (auditRes.status === 'fulfilled' && auditRes.value.success) {
        setAudits(auditRes.value.audits || []);
      }
      if (verifyRes.status === 'fulfilled') {
        setVerification(verifyRes.value);
      }
    } catch (err) {
      console.warn('Could not load blockchain audit records:', err);
      setError('Unable to load audit commitments from the network.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (orderId) {
      fetchAuditData();
    }
  }, [orderId]);

  const handleVerify = async () => {
    try {
      setVerifying(true);
      const res = await blockchainService.verifyOrder(orderId);
      setVerification(res);
    } catch (err) {
      console.error('Verification error:', err);
      setError(err.response?.data?.message || 'Verification request failed');
    } finally {
      setVerifying(false);
    }
  };

  const handleCopy = (text, key) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedHash(key);
      setTimeout(() => setCopiedHash(null), 2000);
    }
  };

  const status = verification?.verificationStatus || 'PENDING';

  const getStatusBadge = () => {
    switch (status) {
      case 'VERIFIED':
        return {
          bg: 'bg-emerald-50 text-emerald-800 border-emerald-300',
          dot: 'bg-emerald-500',
          icon: ShieldCheck,
          label: 'Cryptographically Verified On-Chain',
          desc: 'All order events match immutable smart contract commitments with 100% hash chain integrity.'
        };
      case 'TAMPERED':
        return {
          bg: 'bg-rose-50 text-rose-800 border-rose-300',
          dot: 'bg-rose-600',
          icon: ShieldAlert,
          label: 'TAMPERING DETECTED',
          desc: 'Discrepancy detected between database records and on-chain cryptographic event hashes!'
        };
      case 'INCOMPLETE':
        return {
          bg: 'bg-amber-50 text-amber-800 border-amber-300',
          dot: 'bg-amber-500',
          icon: AlertTriangle,
          label: 'Incomplete Audit Chain',
          desc: 'Some on-chain commitments are missing or sequence gaps exist in stored records.'
        };
      case 'VERIFICATION_UNAVAILABLE':
        return {
          bg: 'bg-slate-100 text-slate-800 border-slate-300',
          dot: 'bg-slate-400',
          icon: Info,
          label: 'Blockchain Verification Paused',
          desc: 'Local integrity valid; blockchain RPC node is currently unreachable for on-chain comparison.'
        };
      default:
        return {
          bg: 'bg-amber-50 text-amber-800 border-amber-300',
          dot: 'bg-amber-500',
          icon: Clock,
          label: 'Commitment Pending',
          desc: 'Events are being queued or mined into block commitments.'
        };
    }
  };

  const badgeConfig = getStatusBadge();
  const StatusIcon = badgeConfig.icon;

  const truncate = (str, front = 10, back = 8) => {
    if (!str || str.length <= front + back) return str;
    return `${str.slice(0, front)}...${str.slice(-back)}`;
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 overflow-hidden shadow-xs">
      {/* Header Bar */}
      <div className="p-6 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-300 text-xs font-semibold border border-indigo-400/30 mb-2">
            <Cpu className="w-3.5 h-3.5 text-indigo-400" />
            <span>FARMlink AI V3.5 • Tamper-Evident Ledger</span>
          </div>
          <h3 className="text-xl font-bold tracking-tight flex items-center gap-2">
            Blockchain Order Audit Trail
          </h3>
          <p className="text-xs text-slate-300 mt-0.5">
            Cryptographically linked Keccak-256 event commitments stored in smart contract registry.
          </p>
        </div>

        <button
          onClick={handleVerify}
          disabled={verifying || loading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-md transition-all disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} />
          <span>{verifying ? 'Verifying Hashes...' : 'Verify On-Chain Integrity'}</span>
        </button>
      </div>

      {/* Verification Status Banner */}
      <div className={`p-5 border-b ${badgeConfig.bg}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-xl bg-white shadow-xs shrink-0 mt-0.5">
              <StatusIcon className="w-5 h-5 text-current" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-sm">{badgeConfig.label}</span>
                {verification?.verifiedEvents !== undefined && (
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-white/80 border border-current">
                    {verification.verifiedEvents} of {verification.totalEvents || audits.length} Verified
                  </span>
                )}
              </div>
              <p className="text-xs mt-1 leading-relaxed opacity-90">{badgeConfig.desc}</p>
            </div>
          </div>

          {/* Network details pill */}
          <div className="text-right text-xs shrink-0">
            {verification?.blockchainNetwork && (
              <span className="block font-bold">
                Network: <span className="uppercase">{verification.blockchainNetwork}</span>
              </span>
            )}
            {verification?.contractAddress && (
              <span className="text-[11px] font-mono opacity-80 block">
                Contract: {truncate(verification.contractAddress, 8, 6)}
              </span>
            )}
          </div>
        </div>

        {/* Tamper Warning Breakdown */}
        {verification?.tamperedEvents?.length > 0 && (
          <div className="mt-4 p-4 rounded-2xl bg-rose-100 border border-rose-300 text-rose-900 text-xs space-y-2">
            <span className="font-extrabold flex items-center gap-1.5 text-rose-950">
              <AlertTriangle className="w-4 h-4 text-rose-700" />
              Specific Discrepancies Detected:
            </span>
            <ul className="list-disc pl-5 space-y-1">
              {verification.tamperedEvents.map((t, idx) => (
                <li key={idx}>
                  <strong>Event #{t.sequence} ({t.eventType}):</strong> {t.reason}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Events Timeline */}
      <div className="p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-indigo-600" />
            Sequential Event Commitments ({audits.length})
          </h4>
          <span className="text-[11px] text-slate-400">
            Hash Chain: Previous Hash &#8594; Current Hash
          </span>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-24 bg-slate-50 rounded-2xl border border-slate-200 animate-pulse" />
            ))}
          </div>
        ) : audits.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-xs">
            No blockchain audit records recorded yet.
          </div>
        ) : (
          <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-slate-200">
            {audits.map((audit) => {
              const isExpanded = expandedSeq === audit.sequence;
              const isConfirmed = audit.transactionStatus === 'CONFIRMED';

              return (
                <div key={audit._id || audit.sequence} className="relative">
                  {/* Sequence Dot */}
                  <div
                    className={`absolute -left-6 top-2 w-5 h-5 rounded-full border-2 border-white flex items-center justify-center text-[10px] font-bold shadow-xs ${
                      isConfirmed ? 'bg-indigo-600 text-white' : 'bg-amber-500 text-white'
                    }`}
                  >
                    {audit.sequence}
                  </div>

                  {/* Event Card */}
                  <div className="bg-slate-50/80 rounded-2xl border border-slate-200/90 p-4 hover:shadow-xs transition-all">
                    {/* Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200">
                          #{audit.sequence} {audit.eventType}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            isConfirmed
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {audit.transactionStatus}
                        </span>
                      </div>

                      <span className="text-[11px] text-slate-400">
                        {formatDateTime(audit.createdAt)}
                      </span>
                    </div>

                    {/* Cryptographic Hashes Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs bg-white rounded-xl p-3 border border-slate-200/80 my-2">
                      <div>
                        <span className="text-[10px] font-bold text-slate-400 uppercase block">
                          Current Event Hash (Keccak-256)
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <code className="text-[11px] text-slate-800 font-mono font-semibold">
                            {truncate(audit.eventHash, 14, 10)}
                          </code>
                          <button
                            type="button"
                            onClick={() => handleCopy(audit.eventHash, `curr-${audit.sequence}`)}
                            className="text-slate-400 hover:text-slate-700 p-0.5"
                            title="Copy full hash"
                          >
                            {copiedHash === `curr-${audit.sequence}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div>
                        <span className="text-[10px] font-bold text-slate-400 uppercase block">
                          Previous Event Hash (Chain Link)
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <code className="text-[11px] text-slate-500 font-mono">
                            {audit.previousEventHash ===
                            '0x0000000000000000000000000000000000000000000000000000000000000000'
                              ? 'Genesis (bytes32(0))'
                              : truncate(audit.previousEventHash, 14, 10)}
                          </code>
                          {audit.previousEventHash !==
                            '0x0000000000000000000000000000000000000000000000000000000000000000' && (
                            <button
                              type="button"
                              onClick={() => handleCopy(audit.previousEventHash, `prev-${audit.sequence}`)}
                              className="text-slate-400 hover:text-slate-700 p-0.5"
                              title="Copy full previous hash"
                            >
                              {copiedHash === `prev-${audit.sequence}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Blockchain Tx info */}
                    {audit.transactionHash && (
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 pt-1">
                        <span className="font-mono">
                          Tx: {truncate(audit.transactionHash, 10, 8)}
                        </span>
                        {audit.blockNumber && (
                          <span className="bg-slate-200/70 text-slate-700 px-2 py-0.5 rounded-md font-semibold">
                            Block #{audit.blockNumber}
                          </span>
                        )}
                        <span className="text-slate-400">
                          Network: {audit.blockchainNetwork || 'Hardhat Local'}
                        </span>
                      </div>
                    )}

                    {/* Expand/Collapse JSON Payload */}
                    <div className="mt-2 text-right">
                      <button
                        type="button"
                        onClick={() => setExpandedSeq(isExpanded ? null : audit.sequence)}
                        className="text-[11px] font-bold text-indigo-700 hover:text-indigo-900 inline-flex items-center gap-1"
                      >
                        <span>{isExpanded ? 'Hide Payload' : 'View Canonical Payload'}</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                    </div>

                    {/* Collapsible Payload Viewer */}
                    {isExpanded && (
                      <div className="mt-2 p-3 bg-slate-900 text-slate-200 rounded-xl text-[11px] font-mono overflow-x-auto">
                        <pre>{JSON.stringify(audit.eventPayload, null, 2)}</pre>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
