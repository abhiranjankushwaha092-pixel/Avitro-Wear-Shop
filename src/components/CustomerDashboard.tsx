import React, { useState } from 'react';
import { Check, Download, KeyRound, Lock, MapPin, Printer, QrCode, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import {
  NEPAL_PROVINCES,
  type CustomPrintRequest,
  type OrderRecord,
  type StoreConfig,
  type SupportMessage,
  type SupportThread,
  type UserProfilePrivate,
} from '../types/avitro';
import { authFetch } from '../lib/firebase';
import {
  createSupportThread,
  customerApproveCustomQuote,
  fetchThreadMessages,
  formatNpr,
  savePrivateProfile,
  sendSupportMessage,
  submitQrPaymentReference,
  publishE2EEPublicKey,
} from '../lib/storeService';
import {
  decryptFromPeer,
  decryptPersonalVault,
  encryptForPeer,
  encryptPersonalVault,
  exportEncryptedKeyBackup,
  importEncryptedKeyBackup,
  rotateUserE2EEIdentity,
  type StoredKeyRecord,
} from '../lib/e2ee';
import { DeliveryRouteMap } from './DeliveryRouteMap';
import { BillInvoiceModal } from './BillInvoiceModal';

interface CustomerDashboardProps {
  isSignedIn: boolean;
  uid: string;
  userEmail: string;
  userName: string;
  config: StoreConfig;
  profile: UserProfilePrivate | null;
  orders: OrderRecord[];
  customRequests: CustomPrintRequest[];
  supportThreads: SupportThread[];
  e2eeKeyRecord: StoredKeyRecord | null;
  onRequireSignIn: () => void;
  onSignOut: () => void;
  onRefreshAccountData: () => void;
  onKeyRecordUpdated: (rec: StoredKeyRecord) => void;
  onConvertQuoteToOrder?: (req: CustomPrintRequest) => void;
}

export function CustomerDashboard({
  isSignedIn,
  uid,
  userEmail,
  userName,
  config,
  profile,
  orders,
  customRequests,
  supportThreads,
  e2eeKeyRecord,
  onRequireSignIn,
  onSignOut,
  onRefreshAccountData,
  onKeyRecordUpdated,
}: CustomerDashboardProps) {
  const [tab, setTab] = useState<'orders' | 'custom' | 'profile' | 'support'>('orders');

  // Profile / Vault state
  const [phone, setPhone] = useState(profile?.phone || '');
  const [province, setProvince] = useState(profile?.province || 'Bagmati Province');
  const [district, setDistrict] = useState(profile?.district || 'Makwanpur');
  const [municipality, setMunicipality] = useState(profile?.municipality || 'Hetauda');
  const [ward, setWard] = useState(profile?.ward || '');
  const [street, setStreet] = useState(profile?.street || '');
  const [vaultAddresses, setVaultAddresses] = useState<string>('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');

  // Key backup state
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupOutput, setBackupOutput] = useState('');
  const [importJson, setImportJson] = useState('');
  const [keyStatusMsg, setKeyStatusMsg] = useState('');

  // Support E2EE chat state
  const [newSubject, setNewSubject] = useState('');
  const [activeThread, setActiveThread] = useState<SupportThread | null>(null);
  const [messages, setMessages] = useState<(SupportMessage & { decodedText?: string })[]>([]);
  const [msgInput, setMsgInput] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  // Invoice print, delivery map toggle & QR pay selection
  const [invoiceOrder, setInvoiceOrder] = useState<OrderRecord | null>(null);
  const [mapOrderId, setMapOrderId] = useState<string | null>(null);
  const [qrOrderId, setQrOrderId] = useState<string | null>(null);
  const [qrOrderImg, setQrOrderImg] = useState<Record<string, { qrDataUrl: string; payloadString: string }>>({});
  const [qrOrderRefDraft, setQrOrderRefDraft] = useState<Record<string, string>>({});
  const [qrOrderStatusMsg, setQrOrderStatusMsg] = useState<Record<string, string>>({});

  React.useEffect(() => {
    if (!profile) return;
    setPhone(profile.phone || '');
    setProvince(profile.province || 'Bagmati Province');
    setDistrict(profile.district || 'Makwanpur');
    setMunicipality(profile.municipality || 'Hetauda');
    setWard(profile.ward || '');
    setStreet(profile.street || '');

    if (profile.encryptedAddressesPayload && e2eeKeyRecord) {
      decryptPersonalVault(e2eeKeyRecord, profile.encryptedAddressesPayload)
        .then(setVaultAddresses)
        .catch(() => setVaultAddresses('[Encrypted with a previous key — restore key backup to view]'));
    }
  }, [profile, e2eeKeyRecord]);

  const loadThreadMessages = async (thread: SupportThread) => {
    setActiveThread(thread);
    const raw = await fetchThreadMessages(thread.id);
    const adminPub = config.adminE2eePubKeyJwk ? (JSON.parse(config.adminE2eePubKeyJwk) as JsonWebKey) : null;
        const decoded = await Promise.all(
      raw.map(async (m) => {
        if (!m.isEncrypted) return { ...m, decodedText: m.plaintext || '' };
        if (!e2eeKeyRecord || !adminPub) {
          return { ...m, decodedText: '[Private message — open on the device with your privacy key]' };
        }
        try {
          const peerPub = m.senderUid === uid ? adminPub : (m.senderPubKey ? (JSON.parse(m.senderPubKey) as JsonWebKey) : adminPub);
          const text = await decryptFromPeer(e2eeKeyRecord, peerPub, m.iv || '', m.ciphertext || '', 'avitro-support-chat');
          return { ...m, decodedText: text };
        } catch {
          return { ...m, decodedText: '[Locked with an older privacy key]' };
        }
      }),
    );
    setMessages(decoded);
  };

  if (!isSignedIn) {
    return (
      <section className="max-w-xl mx-auto px-4 py-20 text-center space-y-5">
        <Lock className="w-10 h-10 text-zinc-400 mx-auto" />
        <h1 className="font-display text-3xl font-bold uppercase tracking-tight">My Account</h1>
        <p className="text-sm text-zinc-600">
          Sign in with Google to check your orders, print your bills, approve custom print prices, save your address, and chat privately with AVITRO.
        </p>
        <button
          type="button"
          onClick={onRequireSignIn}
          className="px-6 py-3 bg-zinc-950 text-white text-sm font-semibold hover:bg-zinc-800"
        >
          Sign In with Google
        </button>
      </section>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg('');
    try {
      let encryptedAddressesPayload = profile?.encryptedAddressesPayload || '';
      if (e2eeKeyRecord) {
        encryptedAddressesPayload = await encryptPersonalVault(e2eeKeyRecord, vaultAddresses);
      }
      await savePrivateProfile(uid, {
        email: userEmail,
        phone,
        province,
        district,
        municipality,
        ward,
        street,
        encryptedAddressesPayload,
      });
      setProfileMsg('Your delivery address and private notes are saved.');
      onRefreshAccountData();
    } catch (err) {
      setProfileMsg(err instanceof Error ? err.message : 'Could not save your details.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCreateThread = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubject.trim()) return;
    const tid = await createSupportThread(newSubject.trim());
    setNewSubject('');
    onRefreshAccountData();
    const created: SupportThread = {
      id: tid,
      userId: uid,
      userName,
      subject: newSubject.trim(),
      status: 'Open',
    };
    await loadThreadMessages(created);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !msgInput.trim()) return;
    setSendingMsg(true);
    try {
      const adminPub = config.adminE2eePubKeyJwk ? (JSON.parse(config.adminE2eePubKeyJwk) as JsonWebKey) : null;
      if (e2eeKeyRecord && adminPub) {
        const env = await encryptForPeer(e2eeKeyRecord, adminPub, msgInput.trim(), 'avitro-support-chat');
        await sendSupportMessage({
          threadId: activeThread.id,
          senderRole: 'customer',
          isEncrypted: true,
          ciphertext: env.ciphertext,
          iv: env.iv,
          senderPubKey: JSON.stringify(env.senderPubKeyJwk),
          keyFingerprint: env.senderFingerprint,
        });
      } else {
        await sendSupportMessage({
          threadId: activeThread.id,
          senderRole: 'customer',
          isEncrypted: false,
          plaintext: msgInput.trim(),
        });
      }
      setMsgInput('');
      await loadThreadMessages(activeThread);
    } finally {
      setSendingMsg(false);
    }
  };

  const handleExportBackup = async () => {
    if (!e2eeKeyRecord || backupPassphrase.length < 8) {
      setKeyStatusMsg('Use at least 8 letters or numbers for your backup password.');
      return;
    }
    const json = await exportEncryptedKeyBackup(e2eeKeyRecord, backupPassphrase);
    setBackupOutput(json);
    setKeyStatusMsg('Secret backup saved! Copy and keep this text somewhere safe to open your private notes on another phone or PC.');
  };

  const handleImportBackup = async () => {
    if (!importJson.trim() || backupPassphrase.length < 8) {
      setKeyStatusMsg('Paste your saved backup text and enter the same password you used to save it.');
      return;
    }
    try {
      const restored = await importEncryptedKeyBackup(uid, importJson.trim(), backupPassphrase);
      await publishE2EEPublicKey({
        uid,
        displayName: userName,
        role: 'customer',
        publicKeyJwk: restored.publicKeyJwk,
        fingerprint: restored.fingerprint,
        keyVersion: restored.keyVersion,
      });
      onKeyRecordUpdated(restored);
      setKeyStatusMsg('Your privacy key has been restored on this device!');
    } catch (err) {
      setKeyStatusMsg(err instanceof Error ? err.message : 'Wrong password or backup text.');
    }
  };

  const handleRotateKeys = async () => {
    const nextRec = await rotateUserE2EEIdentity(uid);
    await publishE2EEPublicKey({
      uid,
      displayName: userName,
      role: 'customer',
      publicKeyJwk: nextRec.publicKeyJwk,
      fingerprint: nextRec.fingerprint,
      keyVersion: nextRec.keyVersion,
    });
    onKeyRecordUpdated(nextRec);
    setKeyStatusMsg(`New privacy key created (v${nextRec.keyVersion}).`);
  };

  const districtsForProvince = NEPAL_PROVINCES.find((p) => p.name === province)?.districts || [];

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-200 pb-6">
        <div>
          <p className="text-xs text-zinc-500">{userEmail} · Private Account</p>
          <h1 className="font-display text-4xl font-bold uppercase tracking-tight mt-1">Welcome, {userName}</h1>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="px-4 py-2 border border-zinc-300 text-xs font-semibold hover:border-zinc-950 self-start"
        >
          Sign Out
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-zinc-200 pb-4">
        {[
          { id: 'orders', label: `My Orders (${orders.length})` },
          { id: 'custom', label: `Custom Prints (${customRequests.length})` },
          { id: 'profile', label: 'Address & Private Notes' },
          { id: 'support', label: `Private Help Chat (${supportThreads.length})` },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as typeof tab)}
            className={`px-4 py-2 text-xs font-semibold border transition-colors ${
              tab === item.id
                ? 'bg-zinc-950 text-white border-zinc-950'
                : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-950'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* ORDERS TAB */}
      {tab === 'orders' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="border border-zinc-200 p-8 text-sm text-zinc-600">
              You have not placed any orders yet.
            </div>
          ) : (
            orders.map((ord) => (
              <div key={ord.id} className="border border-zinc-200 bg-white p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-100 pb-3">
                  <div>
                    <span className="font-mono-num font-bold text-zinc-950">{ord.orderId}</span>
                    <span className="text-xs text-zinc-500 ml-3">
                      {ord.paymentMethod.toUpperCase()} · Payment: <strong>{ord.paymentStatus}</strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-semibold px-2.5 py-1 bg-zinc-100 border border-zinc-200">
                      {ord.orderStatus}
                    </span>
                    <span className="font-mono-num font-bold text-sm">{formatNpr(ord.totalNpr)}</span>
                    {ord.paymentMethod === 'qr' && ord.paymentStatus !== 'paid' && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (qrOrderId === ord.id) {
                            setQrOrderId(null);
                            return;
                          }
                          setQrOrderId(ord.id);
                          if (!config.merchantQrImageUrl && !qrOrderImg[ord.id]) {
                            const resp = await authFetch('/api/payments/qr/generate', {
                              method: 'POST',
                              body: JSON.stringify({
                                orderId: ord.orderId,
                                totalAmount: ord.totalNpr,
                                transactionRef: ord.transactionRef,
                                merchantAccountName: config.merchantQrAccountName,
                                merchantProvider: config.merchantQrProvider,
                                merchantQrPayload: config.merchantQrPayload,
                              }),
                            });
                            if (resp.ok) {
                              const d = await resp.json();
                              setQrOrderImg((prev) => ({
                                ...prev,
                                [ord.id]: { qrDataUrl: d.qrDataUrl, payloadString: d.payloadString },
                              }));
                            }
                          }
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 bg-lime-400 text-zinc-950 hover:bg-lime-300"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        Pay / View QR
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setInvoiceOrder(ord)}
                      className="inline-flex items-center gap-1 text-xs font-semibold underline"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Bill / Invoice
                    </button>
                  </div>
                </div>
                <div className="text-xs text-zinc-600">
                  {ord.items.map((i, idx) => (
                    <span key={idx} className="mr-4">
                      {i.name} ({i.color}/{i.size}) × {i.quantity}
                    </span>
                  ))}
                </div>
                {(ord.courierTrackingRef || ord.deliveryEtaNote || typeof ord.deliveryLat === 'number') && (
                  <div className="text-xs text-zinc-700 space-y-2">
                    {(ord.courierTrackingRef || ord.deliveryEtaNote) && (
                      <p className="font-mono-num">
                        {ord.courierName ? `Courier: ${ord.courierName}` : 'Online Delivery'}
                        {ord.courierTrackingRef ? ` · Tracking: ${ord.courierTrackingRef}` : ''}
                        {ord.deliveryEtaNote ? ` · ${ord.deliveryEtaNote}` : ''}
                      </p>
                    )}
                    {typeof ord.deliveryLat === 'number' && typeof ord.deliveryLng === 'number' && (
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="inline-flex items-center gap-1 text-zinc-600 font-mono-num">
                          <MapPin className="w-3.5 h-3.5" />
                          {ord.deliveryLabel || `${ord.deliveryLat}, ${ord.deliveryLng}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => setMapOrderId(mapOrderId === ord.id ? null : ord.id)}
                          className="text-xs font-semibold underline text-zinc-950"
                        >
                          {mapOrderId === ord.id ? 'Hide Delivery Map' : 'Show Delivery Map'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {mapOrderId === ord.id && typeof ord.deliveryLat === 'number' && typeof ord.deliveryLng === 'number' && (
                  <DeliveryRouteMap
                    destinationLat={ord.deliveryLat}
                    destinationLng={ord.deliveryLng}
                    destinationLabel={ord.deliveryLabel}
                    title="Your Delivery Route"
                  />
                )}

                {qrOrderId === ord.id && ord.paymentMethod === 'qr' && ord.paymentStatus !== 'paid' && (
                  <div className="mt-3 p-4 border border-zinc-300 bg-zinc-50 space-y-3">
                    <div className="flex flex-col sm:flex-row gap-4 items-center">
                      {(config.merchantQrImageUrl || qrOrderImg[ord.id]?.qrDataUrl) && (
                        <div className="space-y-1.5 text-center shrink-0">
                          <img
                            src={config.merchantQrImageUrl || qrOrderImg[ord.id]?.qrDataUrl}
                            alt={`Payment QR for ${ord.orderId}`}
                            className="w-40 h-40 object-contain border border-zinc-300 bg-white p-1.5"
                          />
                          <a
                            href={config.merchantQrImageUrl || qrOrderImg[ord.id]?.qrDataUrl}
                            download={`avitro-qr-${ord.orderId}.png`}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold underline text-zinc-950"
                          >
                            <Download className="w-3 h-3" />
                            Save QR Image
                          </a>
                        </div>
                      )}
                      <div className="space-y-1.5 text-xs flex-1">
                        <div className="font-semibold text-zinc-950">
                          Scan &amp; Pay with QR Code
                        </div>
                        <p className="text-zinc-600">
                          {config.merchantQrAccountName} ({config.merchantQrProvider}) · Amount:{' '}
                          <strong className="font-mono-num text-zinc-950">{formatNpr(ord.totalNpr)}</strong>
                        </p>
                        <p className="text-zinc-600">
                          Ref: <span className="font-mono-num">{ord.transactionRef}</span>
                          {ord.qrProofNote ? ` · Sent Code: ${ord.qrProofNote}` : ''}
                        </p>
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const note = (qrOrderRefDraft[ord.id] || '').trim();
                            if (!note) return;
                            await submitQrPaymentReference(ord, note);
                            setQrOrderStatusMsg((prev) => ({
                              ...prev,
                              [ord.id]: 'Payment code sent! Our team will confirm your payment shortly.',
                            }));
                            onRefreshAccountData();
                          }}
                          className="flex flex-col sm:flex-row gap-2 pt-2"
                        >
                          <input
                            type="text"
                            required
                            value={qrOrderRefDraft[ord.id] ?? ord.qrProofNote ?? ''}
                            onChange={(e) =>
                              setQrOrderRefDraft((prev) => ({ ...prev, [ord.id]: e.target.value }))
                            }
                            placeholder="Enter payment reference code after paying"
                            className="flex-1 px-3 py-1.5 text-xs border border-zinc-300 bg-white"
                          />
                          <button
                            type="submit"
                            className="px-3.5 py-1.5 bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800 whitespace-nowrap"
                          >
                            Send Code
                          </button>
                        </form>
                        {qrOrderStatusMsg[ord.id] && (
                          <p className="text-emerald-700 font-semibold">{qrOrderStatusMsg[ord.id]}</p>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* CUSTOM PRINTING TAB */}
      {tab === 'custom' && (
        <div className="space-y-4">
          {customRequests.length === 0 ? (
            <div className="border border-zinc-200 p-8 text-sm text-zinc-600">
              No custom printing quotation requests submitted yet.
            </div>
          ) : (
            customRequests.map((req) => (
              <div key={req.id} className="border border-zinc-200 bg-white p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-100 pb-3">
                  <div>
                    <span className="font-mono-num font-semibold text-sm">{req.id}</span>
                    <span className="text-xs text-zinc-600 ml-3">
                      {req.garmentType} · {req.color} / {req.size} · {req.quantity} pcs
                    </span>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 bg-zinc-100 border border-zinc-200">
                    {req.status}
                  </span>
                </div>
                <div className="text-xs text-zinc-600 flex flex-wrap gap-4">
                  <span>Positions: {req.printPositions.join(', ')}</span>
                  <span>
                    Artwork:{' '}
                    <a href={req.artworkUrl} target="_blank" rel="noreferrer" className="underline text-zinc-950">
                      {req.artworkFileName}
                    </a>
                  </span>
                </div>
                {req.quotedTotalNpr > 0 && (
                  <div className="p-4 bg-zinc-50 border border-zinc-200 flex flex-wrap items-center justify-between gap-4">
                    <div className="text-xs space-y-1">
                      <div>
                        Garment Cost: <span className="font-mono-num">{formatNpr(req.garmentCostNpr)}</span> · Printing Cost:{' '}
                        <span className="font-mono-num">{formatNpr(req.printingCostNpr)}</span>
                      </div>
                      <div className="text-sm font-bold text-zinc-950">
                        Your Total Price: <span className="font-mono-num">{formatNpr(req.quotedTotalNpr)}</span>
                      </div>
                      {req.adminNotes && <p className="text-zinc-600">Studio Note: {req.adminNotes}</p>}
                    </div>
                    {req.status === 'Quoted' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await customerApproveCustomQuote(req.id);
                          onRefreshAccountData();
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-lime-400 text-zinc-950 text-xs font-bold hover:bg-lime-300"
                      >
                        <Check className="w-4 h-4" />
                        Accept Price &amp; Confirm
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* ADDRESS & PRIVATE NOTES */}
      {tab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <form onSubmit={handleSaveProfile} className="lg:col-span-7 border border-zinc-200 bg-white p-6 space-y-4">
            <h2 className="font-semibold text-base">Saved Delivery Address &amp; Private Notes</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Phone (+977 98...)"
                className="px-3 py-2 text-sm border border-zinc-300"
              />
              <select
                value={province}
                onChange={(e) => {
                  setProvince(e.target.value);
                  const d = NEPAL_PROVINCES.find((p) => p.name === e.target.value)?.districts[0] || '';
                  setDistrict(d);
                }}
                className="px-3 py-2 text-sm border border-zinc-300 bg-white"
              >
                {NEPAL_PROVINCES.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="px-3 py-2 text-sm border border-zinc-300 bg-white"
              >
                {districtsForProvince.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
              <input
                type="text"
                value={municipality}
                onChange={(e) => setMunicipality(e.target.value)}
                placeholder="Municipality"
                className="px-3 py-2 text-sm border border-zinc-300"
              />
              <input
                type="text"
                value={ward}
                onChange={(e) => setWard(e.target.value)}
                placeholder="Ward No."
                className="px-3 py-2 text-sm border border-zinc-300"
              />
            </div>
            <input
              type="text"
              value={street}
              onChange={(e) => setStreet(e.target.value)}
              placeholder="Street / Tole / Landmark"
              className="w-full px-3 py-2 text-sm border border-zinc-300"
            />
            <div className="space-y-1.5 pt-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800">
                <Lock className="w-3.5 h-3.5 text-emerald-700" />
                Personal Private Notes (Only readable on your device)
              </label>
              <textarea
                rows={3}
                value={vaultAddresses}
                onChange={(e) => setVaultAddresses(e.target.value)}
                placeholder="Alternate contact phone, gate directions, or private delivery notes..."
                className="w-full px-3 py-2 text-sm border border-zinc-300"
              />
            </div>
            {profileMsg && <p className="text-xs text-emerald-700 font-medium">{profileMsg}</p>}
            <button
              type="submit"
              disabled={savingProfile}
              className="px-5 py-2.5 bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800"
            >
              {savingProfile ? 'Saving...' : 'Save Address & Notes'}
            </button>
          </form>

          {/* Privacy Key Backup Panel */}
          <div className="lg:col-span-5 border border-zinc-200 bg-zinc-50 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-zinc-900" />
              <h2 className="font-semibold text-base">Your Privacy Key</h2>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Your private notes and support messages are locked on this phone or computer. Save a backup if you plan to switch devices.
            </p>
            <div className="p-3 bg-white border border-zinc-200 text-xs font-mono-num space-y-1">
              <div>Key Version: v{e2eeKeyRecord?.keyVersion || 1}</div>
              <div className="break-all">Key Code: {e2eeKeyRecord?.fingerprint || 'Loading...'}</div>
            </div>

            <div className="space-y-2 border-t border-zinc-200 pt-3">
              <label className="block text-xs font-semibold text-zinc-700">Backup Password (at least 8 letters or numbers)</label>
              <input
                type="password"
                value={backupPassphrase}
                onChange={(e) => setBackupPassphrase(e.target.value)}
                placeholder="Choose a password to lock your backup"
                className="w-full px-3 py-2 text-xs border border-zinc-300 bg-white"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="px-3 py-1.5 bg-zinc-950 text-white text-xs font-semibold"
                >
                  Save Secret Key Backup
                </button>
                <button
                  type="button"
                  onClick={handleRotateKeys}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-zinc-300 bg-white text-xs font-semibold"
                >
                  <RefreshCw className="w-3 h-3" /> Create New Privacy Key
                </button>
              </div>
              {backupOutput && (
                <textarea
                  readOnly
                  rows={3}
                  value={backupOutput}
                  className="w-full p-2 text-[11px] font-mono-num border border-zinc-300 bg-white"
                />
              )}
              <textarea
                rows={2}
                value={importJson}
                onChange={(e) => setImportJson(e.target.value)}
                placeholder="Paste your saved backup text here to open private notes on a new device..."
                className="w-full p-2 text-[11px] font-mono-num border border-zinc-300 bg-white"
              />
              <button
                type="button"
                onClick={handleImportBackup}
                className="px-3 py-1.5 border border-zinc-950 text-xs font-semibold"
              >
                Restore Privacy Key
              </button>
              {keyStatusMsg && <p className="text-xs text-zinc-700 font-medium">{keyStatusMsg}</p>}
            </div>
          </div>
        </div>
      )}

      {/* PRIVATE HELP CHAT */}
      {tab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-4">
            <form onSubmit={handleCreateThread} className="border border-zinc-200 p-4 bg-zinc-50 space-y-2">
              <label className="block text-xs font-semibold">Ask AVITRO a Question</label>
              <input
                type="text"
                required
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                placeholder="Topic (e.g. Size question or Order help)"
                className="w-full px-3 py-2 text-xs border border-zinc-300 bg-white"
              />
              <button
                type="submit"
                className="w-full py-2 bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800"
              >
                Start Chat
              </button>
              <div className="pt-2 border-t border-zinc-200 text-[11px] text-zinc-600 space-y-0.5">
                <div>Or call us: <span className="font-mono-num font-semibold text-zinc-900">{config.supportPhone || '9817215639'}</span></div>
                <div>Email: <span className="font-semibold text-zinc-900">{config.supportEmail || 'Avitro123@gmail.com'}</span></div>
              </div>
            </form>

            <div className="divide-y divide-zinc-200 border border-zinc-200 bg-white">
              {supportThreads.length === 0 ? (
                <p className="p-4 text-xs text-zinc-500">No messages yet.</p>
              ) : (
                supportThreads.map((thr) => (
                  <button
                    key={thr.id}
                    type="button"
                    onClick={() => loadThreadMessages(thr)}
                    className={`w-full text-left p-4 text-xs hover:bg-zinc-50 ${
                      activeThread?.id === thr.id ? 'bg-zinc-100 font-semibold' : ''
                    }`}
                  >
                    <div className="text-zinc-950">{thr.subject}</div>
                    <div className="text-zinc-500 mt-0.5">{thr.status}</div>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-8 border border-zinc-200 bg-white flex flex-col min-h-[420px]">
            {!activeThread ? (
              <div className="flex-1 flex items-center justify-center p-8 text-sm text-zinc-500">
                Choose a chat or start a new one to talk privately with AVITRO.
              </div>
            ) : (
              <>
                <div className="px-5 py-3 border-b border-zinc-200 flex items-center justify-between bg-zinc-50">
                  <div>
                    <div className="font-semibold text-sm">{activeThread.subject}</div>
                    <div className="text-[11px] text-zinc-500 inline-flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                      {config.adminE2eePubKeyJwk
                        ? 'Private Chat — Only you and AVITRO can read this'
                        : 'Direct Help Chat with AVITRO'}
                    </div>
                  </div>
                </div>
                <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[380px]">
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`max-w-[80%] p-3 border text-xs space-y-1 ${
                        m.senderUid === uid
                          ? 'ml-auto bg-zinc-950 text-white border-zinc-950'
                          : 'bg-zinc-50 text-zinc-900 border-zinc-200'
                      }`}
                    >
                      <div className="opacity-70 text-[10px] flex items-center justify-between gap-4">
                        <span>{m.senderRole === 'admin' ? 'AVITRO Team' : 'You'}</span>
                        {m.isEncrypted && <span>Private</span>}
                      </div>
                      <p className="leading-relaxed">{m.decodedText}</p>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleSendMessage} className="p-3 border-t border-zinc-200 flex gap-2">
                  <input
                    type="text"
                    required
                    value={msgInput}
                    onChange={(e) => setMsgInput(e.target.value)}
                    placeholder="Write your message..."
                    className="flex-1 px-3 py-2 text-sm border border-zinc-300"
                  />
                  <button
                    type="submit"
                    disabled={sendingMsg}
                    className="px-4 py-2 bg-zinc-950 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {invoiceOrder && (
        <BillInvoiceModal
          order={invoiceOrder}
          storeName={config.storeName}
          storeLocation={config.location}
          storePhone={config.supportPhone}
          storeEmail={config.supportEmail}
          onClose={() => setInvoiceOrder(null)}
        />
      )}
    </section>
  );
}
